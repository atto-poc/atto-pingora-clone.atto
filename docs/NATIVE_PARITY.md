# Native v0 parity and performance (2026-12-30)

Actual application source revision `3a90d0b232e37f27aa8961ab618207ca9934d813`,
tree `3802c7de37739872359a2efdd86423df28c0f3e8`. Subsequent verification
and documentation commits preserve application source bytes.

Each backend passed 13 wire checks at one and four carriers (26 per
backend), including real loopback origin, bounded binary framing,
physical pool reuse and expiry, outbound authority denial and cancellation
during an upstream request. Actual Linux x86-64 native execution passed
all three lanes in [workflow 52732589640](https://github.com/atto-poc/atto-pingora-clone.atto/actions/runs/52732589640).
Independent hosted HTTP byte-pool conformance passed locally on all three
at both carrier counts. The historical Java workflow executes older source.

| Backend | Compiler revision | Runtime revision |
|---|---|---|
| LLVM | `afa0e93b247db8f4635c566cccbe859c9b63ca59` | same |
| Cranelift | `21b05a77310497fec42e213665d9e337bb1589af` | LLVM `93c14cc8692101b1f3b9e0e508deef5aa020136f` |
| .NET NativeAOT | `b30b38b4b53879a8e783f5409305421dac80903a` | same |

## Local comparative timing

macOS ARM64, eight clients, 512 measured requests per trial, three
rotating trials per combination, exact 65,792-byte binary response
verified on every request. Total 36 trials / 18,432 correct responses.
All modes reused eight physical upstream connections. Same-machine
observations with background compiler work. JVM and zero-GC settings
are unqualified.

| Client mode | Carriers | LLVM req/s | Cranelift req/s | .NET req/s |
|---|---:|---:|---:|---:|
| Persistent | 1 | 432 | 423 | 909 |
| Persistent | 4 | 1714 | 1349 | 1182 |
| New connection | 1 | 453 | 422 | 889 |
| New connection | 4 | 1346 | 1346 | 1115 |

Values are medians. LLVM leads persistent four-carrier throughput;
.NET leads both single-carrier configurations. Median p95 latency
ranged 6.49–28.20 ms LLVM, 7.24–29.43 ms Cranelift, and 9.90–11.18 ms
.NET. Sampled peak RSS medians were 22.86–27.98 MiB LLVM,
23.16–28.41 MiB Cranelift and 35.19–50.09 MiB .NET. LLVM timing used
`13735e01bb4e475f6ca191e342328c2059c1464f`; the final compiler revision
adds a test-only correction. Actual wire CI used the final revision.

The common benchmark is `tools/demo-parity/benchmark-pingora.py` in
atto-platform-conformance. Full per-trial receipts are preserved in the
local parity evidence ledger.
