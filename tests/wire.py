"""Real socket integration; launches the actual Atto guest, not a host proxy."""
import concurrent.futures
import http.client
import http.server
import os
import subprocess
import sys
import threading
import time
import unittest

PAYLOAD = bytes(range(256)) * 257
hits = []
lock = threading.Lock()

class Origin(http.server.BaseHTTPRequestHandler):
  protocol_version = "HTTP/1.1"
  def do_GET(self):
    with lock:
      hits.append((self.path, self.headers.get("Authorization")))
    if self.path == "/no-content":
      self.send_response(204)
      self.end_headers()
      return
    if self.path == "/empty":
      self.send_response(200)
      self.send_header("Content-Length", "0")
      self.end_headers()
      return
    if self.path == "/chunked-large":
      self.send_response(200)
      self.send_header("Content-Type", "application/octet-stream")
      self.send_header("Transfer-Encoding", "chunked")
      self.end_headers()
      try:
        for _ in range(129):
          self.wfile.write(b"2000\r\n" + b"x" * 8192 + b"\r\n")
        self.wfile.write(b"0\r\n\r\n")
      except (BrokenPipeError, ConnectionResetError):
        pass
      return
    if self.path == "/redirect":
      self.send_response(302)
      self.send_header("Location", "http://127.0.0.1:9/")
      data = b"redirect"
    elif self.path == "/encoding":
      self.send_response(200)
      self.send_header("Content-Encoding", "gzip")
      data = b"not actually gzip"
    else:
      self.send_response(404 if self.path == "/missing" else 200)
      data = b"x" * (1048576 + 8192) if self.path == "/large" else PAYLOAD
    self.send_header("Content-Type", "application/octet-stream")
    self.send_header("Content-Length", str(len(data)))
    self.end_headers()
    try:
      self.wfile.write(data)
    except (BrokenPipeError, ConnectionResetError):
      pass
  def log_message(self, *args):
    pass

def request(path="/", method="GET", body=None, headers=None):
  conn = http.client.HTTPConnection("127.0.0.1", 18080, timeout=15)
  try:
    conn.request(method, path, body=body, headers=headers or {})
    res = conn.getresponse()
    return res.status, res.read()
  finally:
    conn.close()

class Wire(unittest.TestCase):
  def test_binary_and_status(self):
    self.assertEqual(request("/blob"), (200, PAYLOAD))
    self.assertEqual(request("/missing"), (404, PAYLOAD))
  def test_empty_responses_and_recovery(self):
    self.assertEqual(request("/empty"), (200, b""))
    self.assertEqual(request("/no-content"), (204, b""))
    self.assertEqual(request("/blob"), (200, PAYLOAD))
  def test_policy_no_egress(self):
    with lock:
      before = len(hits)
    self.assertIn(request("//evil.invalid/")[0], (400, 404))
    self.assertEqual(request("/blob?x=1")[0], 404)
    self.assertEqual(request("/blob", "POST", b"x")[0], 405)
    self.assertEqual(request("/blob", "GET", b"x")[0], 400)
    with lock:
      self.assertEqual(len(hits), before)
  def test_origin_controls(self):
    self.assertEqual(request("/redirect")[0], 502)
    self.assertEqual(request("/encoding")[0], 502)
    self.assertEqual(request("/blob", headers={"Authorization": "Bearer test-secret"}), (200, PAYLOAD))
    with lock:
      self.assertTrue(all(auth is None for _, auth in hits))
  def test_concurrent(self):
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
      results = list(pool.map(lambda _: request("/blob"), range(16)))
    self.assertEqual(results, [(200, PAYLOAD)] * 16)
  def test_oversized_aborts(self):
    try:
      status, data = request("/large")
    except (http.client.IncompleteRead, http.client.RemoteDisconnected, ConnectionResetError):
      pass
    else:
      self.assertNotEqual(status, 200, f"oversized body reported success: {len(data)} bytes")
    self.assertEqual(request("/blob"), (200, PAYLOAD))
  def test_unknown_length_oversized_rejected_before_success(self):
    self.assertEqual(request("/chunked-large")[0], 502)
    self.assertEqual(request("/blob"), (200, PAYLOAD))

if __name__ == "__main__":
  if len(sys.argv) < 2:
    raise SystemExit("usage: wire.py COMPILER [COMPILER ARGS...]")
  origin = http.server.ThreadingHTTPServer(("127.0.0.1", 18081), Origin)
  thread = threading.Thread(target=origin.serve_forever, daemon=True)
  thread.start()
  with open("guest.log", "w+") as log:
    guest = subprocess.Popen(sys.argv[1:], stdout=log, stderr=subprocess.STDOUT)
    try:
      last_probe = "no attempt"
      for _ in range(240):
        if guest.poll() is not None:
          raise RuntimeError(f"guest exited: {guest.returncode}")
        try:
          status, body = request("/health")
          if (status, body) == (200, PAYLOAD):
            break
          last_probe = f"status={status} size={len(body)} prefix={body[:96]!r}"
        except (OSError, http.client.HTTPException) as failure:
          last_probe = f"{type(failure).__name__}: {str(failure)[:160]}"
        time.sleep(.25)
      else:
        with lock:
          hit_count = len(hits)
        raise RuntimeError(f"guest did not pass real readiness probe; origin hits={hit_count}; last={last_probe}")
      result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(Wire))
      if not result.wasSuccessful():
        raise SystemExit(1)
    finally:
      guest.terminate()
      try:
        guest.wait(timeout=10)
      except subprocess.TimeoutExpired:
        guest.kill()
        guest.wait()
      origin.shutdown()
      origin.server_close()
      log.seek(0)
      print(log.read())
