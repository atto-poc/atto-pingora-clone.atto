# Clean release contract

A connection is eligible for idle reuse only when every trusted observation is explicitly true: exact framing completion, drained body, retired read/write obligations, healthy transport, same origin/security identity, live deadline and negotiated keep-alive. Unknown observations retire the connection. This is a pure reference predicate, not a parser or a source of transport authority. Adapter observations must be bound to the current lease generation and sampled at the reuse linearization point. Run `node tests/reuse-policy.mjs`.
