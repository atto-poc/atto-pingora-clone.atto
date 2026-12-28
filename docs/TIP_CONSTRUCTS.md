# Tip-of-spec Atto source: construct traceability

Status: **TARGET SOURCE, NOT_EXECUTED.** Written on 2026-12-25 against
[atto-spec](https://github.com/atto-lang/atto-spec) `main` @ `79303cef` and
[atto-platform-conformance](https://github.com/atto-lang/atto-platform-conformance)
`main` @ `98f24aa6e`.

## Two lanes

| Lane | File | Status |
| --- | --- | --- |
| **Executed v0** | `guest/v0/main.atto` | The code of `src/main.atto` at `27f2aef`, the last commit whose exact-head guest run passed (pinned Java compiler, `tests/wire.py` over real sockets). The `guest.yml` workflow now compiles and runs this file. |
| **Tip** | `src/*.atto`, `tests/scenarios/*.atto` | Uses the newest ratified **and** TARGET constructs so the `atto-source.*` compilers have a real program to converge on. No compiler accepts all of it yet. |

From `b4e2d94` onward the guest workflow compiled `src/main.atto` after
unproven syntax had been added to it, so the exact-head run failed on every
commit. Splitting the lanes keeps executed evidence green while `src/` moves
ahead. When a backend admits the tip `src/main.atto` and it passes
`tests/wire.py`, point `guest.yml` back at it and retire `guest/v0`.

## Fixes made in this pass

- **`overload` is not a keyword.** `src/gap-fill.atto` used to declare three
  differently named functions with `overload`. An overload set is several
  ordinary `fnc` / `mtd` / `constructor` declarations with the same name,
  resolved by source arity, or at the same arity only by distinct nominal
  enum identities (`spec/27-aot-overloads-nested-and-binary-patterns.md` §1).
  The file now shows arity overloads, enum-discriminated same-arity overloads,
  receiver overloads and constructor overloads.
- **A corrupted media type.** An earlier bulk rewrite of `x = y` into
  `set x <- y` also hit the string literal `"text/plain; charset=utf-8"`,
  producing `"text/plain; set charset <- utf-8"`, so the tip proxy would have
  rejected the real UTF-8 text media type. `src/policy.atto` restores it.
- **Synchronous actor calls.** `pool.admit()` on an `ActorRef` is a compile
  error (`decisions/2026-12-22-actor-hop-fences.md` rule 4). Health admission
  is now an `Admit` request; observations are sent messages.
- **Sealed state.** Every actor and container field access goes through
  `handle_state(critical-read | critical-write ...)`, including in
  `tests/scenarios/features.atto`, which also no longer calls `new` on an
  actor (actors have no constructors) or uses a guard block that does not
  leave scope.
- **`accepts_requests(state UpstreamState)`** used a keyword as the parameter
  name and put the type second; fixed in `src/policy.atto`.

## Owner rules applied (2026-12-26)

These three rules come from the language owner. They are enforced with
`tools/lint_atto_owner_rules.py` (in the session workspace) and take precedence
over older spec examples that differ:

1. **Explicit returns.** A value-producing `{ ... }` block (a match arm block, a
   lambda body such as a `handle_state` callback, a `maybe ... else` arm) ends
   with `^ value`. Implicit results are allowed only in
   `if x then y else z fi` and in `::` callable bodies.
2. **`using ... as @name`.** A `using` scope binds a const alias with `@`, or a
   const-mut alias with `mut @` when the scope mutates the resource (writes,
   commits, accepts, sets span attributes).
3. **Ownership sigils at call sites only.** `take!`, `share!` and `copy!`
   appear on arguments, never in parameter, field or return types. Signatures
   use `mut` and `rebind`. `borrow!` is not written; borrowing is implicit,
   and a writable loan is `mut x`.

## Constructs used, and where they are specified

| Construct | Spec source | Used in |
| --- | --- | --- |
| `import x from std.y;` / `import ns`, `+src/...` project sources | `language/static-imports-v2.md` | all |
| Map literal `{ "k" => v }`, Set factory | `language/inline-collection-literals-v1.md` | policy |
| `regex!` with a validated `Regex`, bare Pattern-typed match arms | `language/regex-bang-patterns-v1.md`, `language/first-class-pattern-values-v1.md` | policy |
| `define sealed class ... permits`, `define final class`, `is T as x` arms | `language/sealed-class-hierarchies-v1.md`, `language/type-tests-casts-and-using-v1.md` | policy, main |
| Pattern enums with total coverage | `language/pattern-enums-v1.md` | policy |
| List patterns `[]`, `[x]`, `[_, _ \| _]` | `spec/27-aot-overloads-nested-and-binary-patterns.md` §2 | policy |
| Record/structural patterns `{field: true}` | `spec/27-aot-overloads-nested-and-binary-patterns.md` §2 | policy |
| Typed `match<T>` / `switch<T> ... case/default`, tuple subjects | `language/typed-match-switch-arms-v1.md` | policy, wire, gap-fill |
| `seq` expression blocks, `^` return | `language/return-shorthand-and-sequences-v1.md` | policy, all |
| `requires` contracts, `::` bodies | `language/design-by-contract-v1.md`, `language/callable-body-styles-v1.md` | policy |
| `define newtype ... where ... end` | `language/opaque-newtypes-bounds-const-generics-v1.md` | policy, pool |
| Brace-bar Records `{\|"k" = v\|}` and `with { }` copy-update | `language/unit-tuple-record-v3.md`, `language/with-copy-update-v1.md` | policy, pool |
| Overloads by arity, by nominal enum, `mtd` receivers, constructors, `self(...)` chaining | `spec/27-aot-overloads-nested-and-binary-patterns.md` §1 | gap-fill, policy |
| Named arguments bind slots, never select overloads | `spec/27-optional-and-named-arguments.md` | gap-fill |
| Byte-sequence patterns `bytes[71, 69, 84, 32 \| rest]` | `spec/27-aot-overloads-nested-and-binary-patterns.md` §3.1 | wire |
| `packet { v: bits[4], n: u16be, b: bytes[n], ..rest }` | `spec/27-aot-overloads-nested-and-binary-patterns.md` §3 | wire |
| `ByteView` borrows, explicit `copy!` to own | `spec/27-aot-overloads-nested-and-binary-patterns.md` §3.1 | wire |
| Resource typestate `Conn<Idle>` / `Conn<Leased>`, affine `Lease`, `take!` / `drop!` | `language/resource-typestate-v1.md`, `decisions/2026-12-22-drop-cleanup-ordering.md` | pool |
| Ordinary vs `serial` actor reentrancy (why the pool is not serial) | `spec/05-actors-and-state.md` | pool |
| Sealed `handle_state`, message-only cross-actor calls | `decisions/2026-12-22-actor-hop-fences.md` | pool, main, features |
| Typed request/reply `actors.UnaryRequest<R>`, `mail.respond_with` | `language/actor-job-envelope-v1.md` | pool, main |
| Select policies `once`, `ready<rl=, per=, burst=>`, `case` | `language/select-arm-policies-v1.md` | pool |
| Immediate probes `try_send` -> `Accepted` / `Full(T)` / `Closed(T)` | `spec/27-channel-immediate-probes.md` | pool |
| `define supervisor`, `spawn_actor(..., restart: #transient)`, `spawn ... with { }` | `spec/13-supervisor-hierarchies.md`, `language/actor-spawn-options-v1.md` | main |
| `using await ... as`, `with timeout(...)`, telemetry spans | `language/scoped-resource-timeout-v1.md`, `spec/27-telemetry-source-identity-and-tracing.md` | main |
| `trap!` caller-side Result, ADT payload discard `Err()` | `language/trap-result-v1.md`, `language/adt-payload-discard-patterns-v1.md` | main, pool, tests |
| Pipeline subject patterns `x \|> match \|p\| over` | `language/pipeline-control-subject-patterns-v1.md` | main |
| Duration literals, `time.sleep`, `time.after` | `language/timers-and-sleep-v1.md` | main, pool |
| `#![permissions(...)]` | `language/unified-annotations-attributes-v1.md`, `language/host-permissions-v1.md` | main |
| `<<` directional output | `language/io-direction-shorthand-v1.md` | main, gap-fill, tests |
| Callable types `fnc() -> int` as values | `language/canonical-lambdas-and-closures-v1.md` | tests |

## Not used, on purpose

- `overload` (not a keyword), `_blocking` helpers (rejected by
  `decisions/2026-12-22-suspension.md`), and `0x` / `0b` literals (not in the
  portable lexer).

## What is executable today

`node` runs the JS reference models (`tests/*.mjs`, `formal/*.mjs`) in the
`pool-reference-policy` workflow. `tests/scenarios/tip_self_test.atto` repeats
the same reuse and expiry vectors in Atto, so a backend that admits it gives a
direct Atto-against-reference comparison. `src/pool.atto` is library code for
the native transport milestone. The tip `src/main.atto` still forwards through
the host HTTP adapter, like v0.
