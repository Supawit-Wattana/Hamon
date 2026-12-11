# Workflow evidence

Use the reference for the evidence required by the current action and stage. Classify records using [evidence roles](evidence-roles.md): action citations, action results, and audit evidence. Audit evidence must not block the process.

The [shared guardrails](../../spin/references/guardrails.md) keep these meanings consistent across Hamon, Overdrive, Spin and supporting skills. Hook configuration is separate from current action authority and results.

For new delivery, [milestone records and commands](milestone-workflow.md) govern plans, task attempts, local candidates, Quality and actual manual feedback. The linked task/schema-specific receipts remain the explicit legacy route; select record kind before using a command.

## Roadmap review and Approve

See [roadmap and plan approval evidence](approval-evidence.md#roadmap-review-and-approve).

### Roadmap acceptance

See [roadmap and plan approval evidence](approval-evidence.md#roadmap-acceptance).

### Plan approval

See [roadmap and plan approval evidence](approval-evidence.md#plan-approval).

### Gate rule ownership

See [roadmap and plan approval evidence](approval-evidence.md#gate-rule-ownership).

## Save architecture evidence

See [implementation evidence](../../overdrive-implement/references/implementation-evidence.md#save-architecture-evidence).

## Verify implementation exit

See [implementation evidence](../../overdrive-implement/references/implementation-evidence.md#verify-implementation-exit).

## Candidate and Quality

See [candidate and quality evidence](quality-evidence.md#candidate-and-quality).

### Record candidate findings

See [candidate and quality evidence](quality-evidence.md#record-candidate-findings).

## Verify a recorded handoff

See [handoff evidence](handoff-evidence.md#verify-a-recorded-handoff).

## Required guardrail mode

See [implementation evidence](../../overdrive-implement/references/implementation-evidence.md#required-guardrail-mode).

## Legacy evidence

Set legacy.red to proven, reconstructed, or missing. Link original RED evidence when proven. For legacy work with a known original commit, run capture with the scope input and the full original commit ID to rebuild the starting inventory from Git. Reconcile separate uncommitted starting work from preserved records. For a reconstruction, run the requirement test against that baseline where feasible, retain the original chronology, and give legacy.reconstruction the proof of the reconstructed run. Check whether the accepted Quality rules allow a gap disposition and include that allowance in the approved terms. When they allow it, record the human's explicit decision as legacy.disposition with decision `accept-gap`, by, reference, candidate, planSha256, and source. The proved decision JSON repeats those fields and includes termsSha256 for the approved terms. A changed plan or candidate needs a new decision. If the rules require original evidence and it is unavailable, route the legacy task to Roadmap Review or leave it open.
