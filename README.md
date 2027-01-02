# Atto Pingora

Independent AttoLang reverse proxy experiment inspired by Cloudflare Pingora.
No Cloudflare implementation code is copied. **Experimental, not production-ready.**

## v0 scope

The native integration application is `guest/v0/main.atto`: a fixed loopback origin,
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

The modern guest declares an explicit per-origin client pool of eight
connections, 32 waiters, 5-second idle expiry, 60-second age expiry and a
10-second request deadline. It uses a single-owned hosted HTTP byte stream
and an explicit std.http namespace imported as client. The generic
transport provider owns physical socket lease management. Source owns the
route, status/media and logical byte limits. The earlier Java/Graal
reference used host HTTP machinery; the current native guest verifies
real TCP pool reuse/expiry on all three active backends. No TLS, DNS, caching,
HTTP/2/3, arbitrary routing, HEAD, request-body forwarding, retries or
production security certification is claimed.

## v1 scope

`guest/v1/main.atto` streams bodies, forwards request bodies and headers, and can try a second peer. It needs
compiler support that is not on `main` yet: see [docs/V1_DATA_PLANE.md](docs/V1_DATA_PLANE.md).

## Tip-of-spec source (2026-12-25, TARGET SOURCE)

`src/` is the same proxy rewritten against the tip of
[atto-spec](https://github.com/atto-lang/atto-spec) (`79303cef`): pure policy
(`src/policy.atto`), binary ingress patterns and PROXY protocol v2
(`src/wire.atto`), a typestate connection pool (`src/pool.atto`), real overload
sets (`src/gap-fill.atto`) and a sealed-state `src/main.atto`. It uses TARGET
constructs no compiler accepts yet and is **NOT_EXECUTED**. The earlier `guest/v0/main.atto`
at commit `887ba206` was the last pinned Java reference. The current
native integration lane uses the modern executable `guest/v0/main.atto`;
the broader tip source remains separate target coverage.
See [docs/TIP_CONSTRUCTS.md](docs/TIP_CONSTRUCTS.md) for the construct-to-spec
map and the fixes in this pass (including: `overload` is not a keyword).

## Borrowing from two owners

[Connection expiry](tests/scenarios/pool_expiry.atto) selects the earlier of the idle deadline
and the absolute age limit. `lt=limit` ties the returned view to both candidate deadlines.
Reuse extends the idle deadline, while the age limit still caps the lease. The guest exits
with `10`, the change in effective expiry.

Run this standalone example with a compiler that supports the
[named lifetime syntax](https://github.com/atto-lang/atto-spec/blob/6c0d0d0c635c2bd10efd3206b806289c95d13928/spec/27-inferred-lifetimes.md).
The `lt!` binder is part of the signature. Ordinary calls infer their loans.

## Verification

The native application uses the same source on LLVM, Cranelift and .NET
NativeAOT. All three passed the actual 13-case wire suite at one and four
carriers locally and in Linux CI. The existing
Java reference CI runs an explicitly pinned historical source and Java
compiler. The governing additive HTTP byte/connection-pool contract is
proposed in [atto-spec #1193](https://github.com/atto-lang/atto-spec/pull/1193).

The actual native wire harness expects a compiled guest or trusted source
compiler adapter that admits separate capability grants:

```sh
python3 -B tests/wire.py /path/to/native-launcher \
  --allow-net-listen=127.0.0.1:18080 \
  --allow-net-connect=127.0.0.1:18081
```

For an adapter that compiles source, append its normal platform/source
arguments. The test serves a real local origin and exercises exact binary,
content-length and chunked framing, duplicate/unsupported media, invalid
origin framing, premature EOF, 1 MiB quota, concurrent clients, real TCP
pool reuse and idle expiry, close-driven retirement, explicit denial with
no outbound socket, and shutdown while the origin is pending. The Python
harness supplies no proxy behavior. Formal pool-model checks remain
independent source-free evidence. See [native parity and performance](docs/NATIVE_PARITY.md)
for exact revisions and comparative timings.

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
