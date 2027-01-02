# v1 data plane

`guest/v1/main.atto` is the streaming successor of `guest/v0/main.atto`. v0 stays: it is the program that CI
runs today.

## Status

**Works on all five backends with a compiler from `main`.** It uses the host operations in
[atto-spec `language/hosted-http-proxy-v1.md`](https://github.com/atto-lang/atto-spec/blob/main/language/hosted-http-proxy-v1.md),
which reached `main` of the five compilers on 2027-01-02. Checked on Linux x64 with LLVM `5354cb64`, Cranelift `0cef332c`
([run](https://github.com/the1mills/atto-ci-mirror-test/actions/runs/53258972310)), Java `042fa3fa`, Graal `db0e129a` ([run](https://github.com/the1mills/atto-ci-mirror-test/actions/runs/53259335849)) and .NET `67d710eb`
([run](https://github.com/the1mills/atto-ci-mirror-test/actions/runs/53259335834)): all 20 wire checks pass on each.

The results below are from the earlier run on the compiler branches.

On Linux x64 all 20 wire checks of [proxy-lab](https://github.com/atto-lang/atto-platform-conformance/tree/main/tools/proxy-lab)
pass on LLVM, Cranelift, .NET, Java and Graal ([run](https://github.com/the1mills/atto-ci-mirror-test/actions/runs/53211102768)).
Replacing the worker under load was tested with the
[reverse proxy](https://github.com/atto-poc/atto-reverse-proxy-demo.atto/blob/feat/native-data-plane-20270101/docs/DATA_PLANE.md),
not with this program.

Commits of this run: Cranelift `5aac6142`, .NET `daa83d87`, Java `3c5bcb45`, Graal `89a57de1`, and LLVM `76561f7e`, which
is the proxy branch plus [atto-source.llvm #2940](https://github.com/atto-lang/atto-source.llvm/pull/2940). Cranelift programs use the same
LLVM runtime.

## Speed

Measured on a shared 4-core Linux runner with 64 clients, median of three rounds, no errors ([run](https://github.com/the1mills/atto-ci-mirror-test/actions/runs/53211102768)).
The load program and the origins run on the same machine, so compare only numbers from this table.

| Proxy | 1 KiB, requests/s | 64 KiB, requests/s |
|---|--:|--:|
| Pingora, 4 threads | 62,127 | 24,824 |
| LLVM | 51,020 | 29,824 |
| Cranelift | 50,952 | 30,254 |
| .NET | 35,850 | 24,629 |
| Java | 35,187 | 23,835 |
| Graal | 26,277 | 18,886 |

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
