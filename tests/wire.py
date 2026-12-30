"""Real socket integration; launches the actual Atto guest, not a host proxy."""
import concurrent.futures
import http.client
import http.server
import os
import signal
import tempfile
import subprocess
import sys
import threading
import time
import unittest

PAYLOAD = bytes(range(256)) * 257
hits = []
lock = threading.Lock()
accepted = 0
active = set()
slow_started = threading.Event()
slow_release = threading.Event()

class Origin(http.server.BaseHTTPRequestHandler):
  protocol_version = "HTTP/1.1"
  def setup(self):
    global accepted
    super().setup()
    with lock:
      accepted += 1
      self.connection_id = accepted
      active.add(self.connection_id)

  def finish(self):
    try:
      super().finish()
    finally:
      with lock:
        active.discard(self.connection_id)

  def do_GET(self):
    with lock:
      hits.append((self.path, self.headers.get("Authorization"), self.connection_id))
    if self.path == "/slow":
      slow_started.set()
      slow_release.wait(20)
    if self.path == "/chunked-blob":
      self.send_response(200)
      self.send_header("Content-Type", "application/octet-stream")
      self.send_header("Transfer-Encoding", "chunked")
      self.end_headers()
      try:
        for offset in range(0, len(PAYLOAD), 1013):
          chunk = PAYLOAD[offset:offset + 1013]
          self.wfile.write(f"{len(chunk):x}\r\n".encode() + chunk + b"\r\n")
        self.wfile.write(b"0\r\n\r\n")
      except (BrokenPipeError, ConnectionResetError):
        pass
      return
    if self.path == "/bad-framing":
      self.send_response(200)
      self.send_header("Content-Length", "4")
      self.send_header("Content-Length", "5")
      self.end_headers()
      self.close_connection = True
      try:
        self.wfile.write(b"test!")
      except (BrokenPipeError, ConnectionResetError):
        pass
      return
    if self.path == "/truncated":
      self.send_response(200)
      self.send_header("Content-Type", "application/octet-stream")
      self.send_header("Content-Length", "100")
      self.send_header("Connection", "close")
      self.end_headers()
      self.close_connection = True
      try:
        self.wfile.write(b"only a partial response")
      except (BrokenPipeError, ConnectionResetError):
        pass
      return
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
    if self.path == "/limit":
      data = bytes(range(256)) * 4096
    if self.path == "/unsupported-media":
      self.send_header("Content-Type", "application/json")
    else:
      self.send_header("Content-Type", "application/octet-stream")
    if self.path == "/duplicate-media":
      self.send_header("Content-Type", "text/plain")
    if self.path == "/connection-close":
      self.send_header("Connection", "close")
      self.close_connection = True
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
      self.assertTrue(all(auth is None for _, auth, _ in hits))
  def test_concurrent(self):
    with lock:
      start = len(hits)
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
      results = list(pool.map(lambda _: request("/blob"), range(16)))
    self.assertEqual(results, [(200, PAYLOAD)] * 16)
    with lock:
      matched = [connection for path, _, connection in hits[start:] if path == "/blob"]
    self.assertEqual(len(matched), 16)
    self.assertLessEqual(len(set(matched)), 8, "pool exceeded eight connections during clean burst")
  def test_oversized_aborts(self):
    self.assertEqual(request("/large")[0], 502)
    self.assertEqual(request("/blob"), (200, PAYLOAD))
  def test_exact_quota_accepted(self):
    self.assertEqual(request("/limit"), (200, bytes(range(256)) * 4096))
  def test_unknown_length_oversized_rejected_before_success(self):
    self.assertEqual(request("/chunked-large")[0], 502)
    self.assertEqual(request("/blob"), (200, PAYLOAD))

  def test_binary_chunked_and_bad_origin_framing(self):
    self.assertEqual(request("/chunked-blob"), (200, PAYLOAD))
    for path in ("/duplicate-media", "/unsupported-media", "/bad-framing", "/truncated"):
      with self.subTest(path=path):
        self.assertEqual(request(path)[0], 502)
        self.assertEqual(request("/blob"), (200, PAYLOAD))

  def test_origin_connection_reuse_and_idle_expiry(self):
    # Start with no reusable earlier idle connections. Three sequential
    # requests must then use the same independently observed TCP connection.
    time.sleep(5.2)
    with lock:
      start = len(hits)
    for _ in range(3):
      self.assertEqual(request("/blob"), (200, PAYLOAD))
    with lock:
      connections = [connection for path, _, connection in hits[start:] if path == "/blob"]
    self.assertEqual(len(connections), 3)
    self.assertEqual(len(set(connections)), 1, "clean upstream responses did not reuse a connection")
    prior = connections[0]
    time.sleep(5.2)
    self.assertEqual(request("/blob"), (200, PAYLOAD))
    with lock:
      renewed = hits[-1][2]
    self.assertNotEqual(prior, renewed, "expired upstream connection was reused")
    self.assertTrue(wait_origin_retired(prior), "expired upstream socket remained live")

  def test_close_response_does_not_reuse_old_connection(self):
    self.assertEqual(request("/connection-close"), (200, PAYLOAD))
    with lock:
      closed = hits[-1][2]
    self.assertEqual(request("/blob"), (200, PAYLOAD))
    with lock:
      self.assertNotEqual(closed, hits[-1][2])
    self.assertTrue(wait_origin_retired(closed))


def wait_origin_retired(connection=None, timeout=3):
  deadline = time.monotonic() + timeout
  while time.monotonic() < deadline:
    with lock:
      retired = not active if connection is None else connection not in active
      if retired:
        return True
    time.sleep(.02)
  return False


def readiness(guest, *, denied=False):
  last_probe = "no attempt"
  for _ in range(240):
    if guest.poll() is not None:
      raise RuntimeError(f"guest exited: {guest.returncode}")
    try:
      status, body = request("/not-configured" if denied else "/health")
      ready = status == 404 if denied else (status, body) == (200, PAYLOAD)
      if ready:
        return
      last_probe = f"status={status} size={len(body)} prefix={body[:96]!r}"
    except (OSError, http.client.HTTPException) as failure:
      last_probe = f"{type(failure).__name__}: {str(failure)[:160]}"
    time.sleep(.25)
  with lock:
    hit_count = len(hits)
  raise RuntimeError(f"guest did not pass real readiness probe; origin hits={hit_count}; last={last_probe}")


def stop_guest(guest, timeout=10):
  if guest.poll() is None:
    guest.terminate()
    try:
      guest.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
      guest.kill()
      guest.wait()
      raise RuntimeError("guest did not physically retire on SIGTERM")
  if guest.returncode not in (0, 128 + signal.SIGTERM):
    raise RuntimeError(f"guest shutdown did not report a clean terminal outcome: {guest.returncode}")


def check_cancel_inflight(guest):
  # Shutdown while an authenticated origin read is pending, without waiting
  # for the upstream request deadline to expire.
  client_done = threading.Event()
  def pending():
    try:
      request("/slow")
    except (OSError, http.client.HTTPException):
      pass
    finally:
      client_done.set()
  thread = threading.Thread(target=pending, daemon=True)
  thread.start()
  if not slow_started.wait(5):
    raise RuntimeError("cancellation probe never reached the real origin")
  try:
    stop_guest(guest, timeout=5)
  finally:
    slow_release.set()
    thread.join(5)
  if not client_done.is_set() or not wait_origin_retired():
    raise RuntimeError("cancelled proxy or upstream lease did not physically retire")
  print("PINGORA_INFLIGHT_CANCELLATION_PASS")


def check_denied_connect(command, log):
  allowed = [arg for arg in command if arg.startswith("--allow-net-connect=")]
  if allowed != ["--allow-net-connect=127.0.0.1:18081"]:
    raise RuntimeError("exact separate origin connect grant is required for this probe")
  denied_command = [arg for arg in command if not arg.startswith("--allow-net-connect=")]
  with lock:
    before = accepted, len(hits)
  guest = subprocess.Popen(denied_command, stdout=log, stderr=subprocess.STDOUT)
  try:
    readiness(guest, denied=True)
    if request("/blob")[0] != 502:
      raise RuntimeError("unauthorized origin request did not fail closed")
    with lock:
      if (accepted, len(hits)) != before:
        raise RuntimeError("unauthorized origin caused a TCP accept or request")
    print("PINGORA_DENIED_ORIGIN_NO_CONNECT_PASS")
  finally:
    stop_guest(guest)
  if not wait_origin_retired():
    raise RuntimeError("denied-origin guest leaked an upstream connection")


if __name__ == "__main__":
  if len(sys.argv) < 2:
    raise SystemExit("usage: wire.py NATIVE_LAUNCHER [ARGS INCLUDING DIRECTIONAL GRANTS...]")
  command = sys.argv[1:]
  if "--allow-net-listen=127.0.0.1:18080" not in command:
    raise SystemExit("explicit scoped listen grant required")
  origin = http.server.ThreadingHTTPServer(("127.0.0.1", 18081), Origin)
  thread = threading.Thread(target=origin.serve_forever, daemon=True)
  thread.start()
  with tempfile.TemporaryFile(mode="w+") as log:
    guest = subprocess.Popen(command, stdout=log, stderr=subprocess.STDOUT)
    try:
      readiness(guest)
      result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(Wire))
      if not result.wasSuccessful():
        raise SystemExit(1)
      check_cancel_inflight(guest)
      check_denied_connect(command, log)
      with lock:
        print(f"PINGORA_WIRE_PASS cases={result.testsRun + 2} origin_accepts={accepted} origin_requests={len(hits)} active_upstream={len(active)}")
    finally:
      try:
        if guest.poll() is None:
          stop_guest(guest)
      finally:
        slow_release.set()
        origin.shutdown()
        origin.server_close()
        log.seek(0)
        print(log.read())
