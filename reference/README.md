# Executable pool ledger reference

This synchronous, single-owner reference issues opaque, object-identity phase tickets. It models capacity, per-origin limits, spent/foreign tickets, physical retirement and shutdown without opening sockets. The trusted adapter must supply clean framing and physical retirement evidence; this reference cannot establish those observations. Opening at exhausted generation retires instead of becoming unusable idle. No cross-thread or Atto execution claim. Run `node tests/pool-ledger.mjs`.
