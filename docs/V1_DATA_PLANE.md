# v1 data plane

`guest/v1/main.atto` is the streaming successor of `guest/v0/main.atto`. v0 stays: it is the program that CI
runs today.

## Status

**Not yet runnable with a compiler from `main`.** The program uses host operations proposed in
[atto-spec `language/hosted-http-proxy-v1.md`](https://github.com/atto-lang/atto-spec/blob/docs/hosted-http-proxy-20270101/language/hosted-http-proxy-v1.md).
Support is being added on the `feat/proxy-data-path-20270101` branches of the LLVM, Cranelift, .NET,
Graal and Java compilers. Until a wire run on a backend is recorded here, treat that backend as unproven.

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
`upstream_peer` picks the origin. In `main.atto`, and the headers set before `relay_response` are the response filter. `/private/` gives 403 and other
methods give 405.

It listens on `127.0.0.1:18185` with 128 pooled worker actors. Origins are ports 18181, 18182 and 18184 on
loopback.

## Limits

No TLS, HTTP/2, caching, health checks or DNS. Keep it on loopback. There are no performance numbers yet.

## Changing the code while it runs

Every response carries `X-Proxy-Version`. Pingora upgrades by starting a second process and passing it the
listening sockets. Here the process and its sockets stay, and only the `PingoraWorker` actor is replaced. A
worker switches when it has no receive running, so responses in progress finish on the code that started them.
