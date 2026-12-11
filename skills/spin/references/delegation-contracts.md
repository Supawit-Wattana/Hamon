# Controlled assignment execution

Read this with [specialist coordination](delegation.md) when dispatching, recovering or incorporating a worker. The coordinator uses native tools; these helpers record and validate their boundaries. Direct work remains available. Preserve the project's existing human decisions and scoped holds.

## Instructions and preparation

`delegation.mjs prepare REQUEST` is read-only and produces assignment schema 2. Include the owning built-in skill, plus additive project instructions. A custom note cannot replace an owning skill. The instruction manifest pins the entrypoints and required references selected for the domain, role, stage and explicit additional references. Its local brief resolves the actual installed paths, narrow write scope and stop condition. Give the worker that brief. For cloud routes, every essential resource must already appear in the approved text within the existing grant and input budget; paths and catalog entries do not expose their contents.

Schema-1 packets remain readable as legacy/unverified execution evidence. Packet verification, native execution qualification and canonical incorporation are separate observations. Pure `verify` returns packet-only assurance, not a workflow transition.

## Native collector and observed capabilities

A coordinator explicitly registers a collector public key for one route, executor/version/profile/worktree and selected definition paths. Keep the private key in the collector's control plane outside the child workspace. Existing setup authority may authorize this project registration; reuse it. Registration changes neither native profiles nor models and does not dispatch a probe.

```sh
node "<spin>/scripts/delegation-capabilities.mjs" collector-preview .hamon/scratch/collector.json
node "<spin>/scripts/delegation-capabilities.mjs" collector-register .hamon/scratch/collector.json EXACT_PREVIEW
node "<spin>/scripts/delegation-capabilities.mjs" record .hamon/scratch/captured-observation.json
```

Use the selected project root. The collector signs exact capture bytes including hashes of referenced native launch, instruction exposure, permissions, hook decisions, result packet and terminal evidence. Definition proofs must match the registered paths and remain current. Fixture-purpose collectors never qualify native execution. A signature authenticates the trusted collector; it does not prove that a model understood or followed instructions, nor protect against a malicious project owner who changes the trust configuration.

Keep raw native events alongside normalized receipts. Capture actual child identity: Codex/Claude require their child `agent_id` as well as the parent session; a parent environment variable, cwd or role label is not a child identity. Missing or unsupported correlation remains explicit. Read/verify assignments need observed effective restrictions. A read-only native tool envelope is sufficient only for its closed supported read tools; arbitrary terminal execution requires an observed read-only sandbox or equivalent filesystem isolation. Shared writer admission needs measured delegation-owner denial for each exposed covered mutation tool. This establishes bounded tool coverage, not universal fencing.

## Durable lifecycle

Retain the prepare response, then use its `assignment` with lifecycle records. Each request has a stable `requestId`, `attemptId` and `expectedEvent` (null initially, then the last returned event SHA). Reusing a request ID with different bytes is a conflict.

```sh
node "<spin>/scripts/delegation.mjs" record .hamon/scratch/prepared.json .hamon/scratch/event.json
node "<spin>/scripts/delegation.mjs" inspect .hamon/scratch/prepared.json
```

| State | Evidence and effect |
|---|---|
| `prepared` | Retains the exact packet; a write assignment reserves the one shared-worktree writer. |
| `dispatch-intent` | Requires applicable observed preflight capabilities and fresh inputs. Returns a launch challenge and `dispatch-once`. Put that challenge in the native request/capture. |
| `dispatched` / `dispatch-unknown` | Retains the acknowledged handle or explicit uncertainty. An identical intent replay returns `reconcile-only`; it never authorizes another launch. |
| `ready` | Requires the current child's signed handshake, launch correlation, instructions and permissions. Activates only that fresh writer actor and task epoch. |
| `returned` | Retains the exact result packet bound to the signed native result. Writers require observed native terminal drain before releasing ownership. |
| `verified` | Rechecks the result, current context, role contract, capabilities and any required independence. |
| `incorporated` | Binds the verified source to the owning writer's actual canonical receipt. It grants no new human approval. |
| `cancel-requested` | Immediately rejects late results and covered writes. |
| `stopped-cancelled` | Releases any outstanding reservation only after correlated native terminal/drain evidence; an undispatched cancellation needs no invented worker. |

The registry is under `.hamon/coordination/assignments/<assignment-digest>/`. Runtime ownership is a projection; immutable claims remain authoritative when that file is absent or stale. A new operation reconciles committed history before making another claim. Old writer identities stay retired, including a child stopped before ready. Time expiry alone cannot authorize replacement. Migration waits for live or unresolved writer claims; drained history remains preserved.

After a crash, inspect the registry and query the exact native launch/handle before any redispatch. If the backend cannot resolve the uncertain launch, retain the hold on its dependent edits and continue independent permitted work. Interrupted lock recovery requires inspection of the reported owner/guard path; do not delete a live or unidentifiable owner to force progress.

## Typed results and canonical incorporation

New packets use result schema 2 with the common assignment identity, worker identity, outcome, summary and evidence plus a role-specific `payload`:

- Reviewer: `assessedLenses`, findings with stable IDs/lenses/summary/blocking/evidence, and limitations. Account for every assigned lens. A valid review can report no findings. When required, `independentOf` links the retained author result and the reviewer uses distinct fresh context.
- Verifier: approved check/command/run and candidate-bound observation proofs, exit status and actual passed/failed/skipped/total counts. Preserve approved named-case denominators and explicit limitations.
- Implementer: candidate and observation proofs, with GREEN explicitly observed or unobserved. An unobserved value is not GREEN or delivery readiness.
- Author: proposal artifact proofs and limitations; coordinator publishes through the owning procedure.
- Explorer/Researcher/Operator: observations and limitations, with evidence and actual authorized scope.

Partial, failed, cancelled and superseded outputs stay historical. Provider truncation, refusal, filtering, interruption and unsupported message shapes cannot become completed evidence.

Canonical records retain `delegatedResults` proofs. A source finding must have its corresponding canonical row (`sourceResult`, ID, blocking status and the existing disposition/reference) or an explicit valid disposition. Preserve the required named decisions and test checks. The milestone operation result or requirements revision's delegation receipt binds the source assignment/result/verified event/native receipt to the actual canonical write. Exact retries reuse that receipt even if the writer already advanced the checkpoint; arbitrary JSON or an unrelated proof cannot serve as incorporation.

Use current [result helpers](../scripts/delegation-results.mjs), [domain receipt validators](../scripts/delegation-domain-receipt.mjs) and existing domain writers. Keep the canonical procedure as the authority; this contract adds traceability rather than another approval plan.
