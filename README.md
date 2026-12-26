# Atto Pingora

Independent AttoLang reverse proxy experiment inspired by Cloudflare Pingora.
No Cloudflare implementation code is copied. **Experimental, not production-ready.**

## v0 scope

The executed application is `guest/v0/main.atto`: a fixed loopback origin,
pooled source actors, closed route list, bodyless GET, bounded binary response
buffering before downstream commitment, explicit await/backpressure, no automatic retry, no caller-selected
upstream, no inbound header forwarding, and fail-closed media/status admission.
The listener is 127.0.0.1:18080 and origin is 127.0.0.1:18081. This is not a
transparent HTTP proxy: it intentionally drops origin metadata other than a
small media-type allowlist and accepts only selected final statuses.

The safety profile reads at most 8192 bytes per pull and buffers at most 1 MiB
of logical response bytes per worker (eight pooled workers). It commits the
response only after EOF and rejects oversized known- or unknown-length bodies
with 502. This is not a physical heap bound: boxed values and runtime copies
add overhead. True streaming requires a downstream abort primitive that cannot
silently complete a truncated successful response.

The current Java/Graal transport uses host HTTP machinery (including its
client pool). Pooled actors are not a proof of shared socket pooling, actual
connection reuse, zero-copy, native AOT or throughput. No TLS, DNS, caching,
HTTP/2/3, arbitrary routing, HEAD, request-body forwarding, retries or
production security certification is claimed.

## Tip-of-spec source (2026-12-25, TARGET SOURCE)

`src/` is the same proxy rewritten against the tip of
[atto-spec](https://github.com/atto-lang/atto-spec) (`79303cef`): pure policy
(`src/policy.atto`), binary ingress patterns and PROXY protocol v2
(`src/wire.atto`), a typestate connection pool (`src/pool.atto`), real overload
sets (`src/gap-fill.atto`) and a sealed-state `src/main.atto`. It uses TARGET
constructs no compiler accepts yet and is **NOT_EXECUTED**. `guest/v0/main.atto`
is the last code that passed the exact-head guest run, and CI now runs that file.
See [docs/TIP_CONSTRUCTS.md](docs/TIP_CONSTRUCTS.md) for the construct-to-spec
map and the fixes in this pass (including: `overload` is not a keyword).

## Verification

`SOURCE_REF` pins the public Java compiler; the workflow builds it and checks
and executes the real guest against a deterministic local origin. Python is
test harness only, not a proxy or user-facing CLI. Until the exact-head run
passes, this is unverified source, not a runnable release. Other backends are
NOT_EXECUTED. No private checkout token is required.

Run with JDK 25 and the pinned compiler built via Maven:
```sh
export ATTO_SOURCE_DIR=/path/to/atto-source.java
bash scripts/compiler.sh --check --platform=server guest/v0/main.atto
python3 tests/wire.py bash scripts/compiler.sh --platform=server --allow-net=127.0.0.1:18080,127.0.0.1:18081 guest/v0/main.atto
```

## Next milestones

1. Replace the host HTTP adapter with native Atto framing and capability-scoped
   readiness-based TCP connect/listen/read/write and cancellation.
2. Sharded origin pools with exclusive leases, bounded waiters, idle/age expiry,
   generation-safe retirement and global/per-origin connection budgets.
3. Restore streaming with verified incomplete-response/abort semantics; strict incremental HTTP/1.1 framing, header sanitization, TLS validation,
   configured upstream allowlists and explicit safe-retry policy.
4. Native compiled guest parity, formal pool lifecycle checking, adversarial
   wire tests and same-machine NGINX/Pingora/Atto benchmarks. No throughput
   claims until measurement.
