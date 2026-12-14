# Ledger refinement check

Replays representative histories for every reachable state of an independent two-origin, one-credit, three-generation abstract phase model, compares each transition to the executable host ledger and checks spent tickets. This is bounded sequential trace refinement; not thread linearizability, I/O, or guest evidence. Run `node tests/pool-ledger-refinement.mjs`.
