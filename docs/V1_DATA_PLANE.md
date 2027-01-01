# v1 data plane

`guest/v1/main.atto` is the streaming successor of `guest/v0/main.atto`. v0 stays: it is the program that CI
runs today.

## Status

**Works on all five backends, but not yet with a compiler from `main`.** It needs the host operations in
[atto-spec `language/hosted-http-proxy-v1.md`](https://github.com/atto-lang/atto-spec/blob/docs/hosted-http-proxy-20270101/language/hosted-http-proxy-v1.md),
which are on the `feat/proxy-data-path-20270101` branches of the five compilers.

On Linux x64 all 20 wire checks of [proxy-lab](https://github.com/atto-lang/atto-platform-conformance/tree/feat/proxy-lab-20270101/tools/proxy-lab)
pass on LLVM, Cranelift, .NET, Java and Graal
([run](https://github.com/the1mills/atto-ci-mirror-test/actions/runs/53197425319); that run is marked failed because its later speed step had a script error).
Replacing the worker under load was tested with the
[reverse proxy](https://github.com/atto-poc/atto-reverse-proxy-demo.atto/blob/feat/native-data-plane-20270101/docs/DATA_PLANE.md),
not with this program.

The commits of this run: LLVM `ebc42963`, Cranelift `5aac6142`, .NET `daa83d87`, Java `ab0695f7`, Graal `5064d2b5`.

## Speed

Measured on a shared 4-core Linux runner with 64 clients, median of three rounds, no errors
([run](https://github.com/the1mills/atto-ci-mirror-test/actions/runs/53203700151)). The load program and the origins run on the same machine, so compare only numbers
from this table.

| Proxy | 1 KiB, requests/s | 64 KiB, requests/s |
|---|--:|--:|
| Pingora, 4 threads | 46,544 | 17,593 |
| LLVM | 32,093 | 19,921 |
| Cranelift | 31,903 | 19,764 |
| Java | 24,326 | 16,363 |
| .NET | 23,286 | 16,413 |
| Graal | 16,021 | 12,179 |

"Pingora" here is a minimal proxy on the real library. It has none of this clone's path rules or failover.

## What changed from v0

| | v0 | v1 |
|---|---|---|
| Response body | buffered, 1 MiB limit | streamed, 1 GiB limit |
| Who moves the bytes | Atto source | the runtime |
| Methods | GET without a body | GET, HEAD, POST, PUT, PATCH, DELETE |
| Request body and headers | not forwarded | forwarded, hop-by-hop headers dropped |
| Origins | one | three, chosen by path |
| Failover | none | one other peer, only for GET and HEAD without a body |
| Origin breaks in the middle of a body | 502 | the client connection is closed |

The last row is a real trade: v0 can still send 502 because it holds the whole body first. v1 has already sent
the status by then.

The source is split like a Pingora service. In `policy.atto`, `request_filter` refuses a request and
`upstream_peer` picks the origin. In `main.atto`, the headers set before `relay_response` are the response filter.
`/private/` gives 403 and other
methods give 405.

It listens on `127.0.0.1:18185` with 128 pooled worker actors. Origins are ports 18181, 18182 and 18184 on
loopback.

## Limits

No TLS, HTTP/2, caching, health checks or DNS. Keep it on loopback.

## Changing the code while it runs

Every response carries `X-Proxy-Version`. Pingora upgrades by starting a second process and passing it the
listening sockets. Here the process and its sockets stay, and only the `PingoraWorker` actor is replaced. A
worker switches when it has no receive running, so responses in progress finish on the code that started them.
