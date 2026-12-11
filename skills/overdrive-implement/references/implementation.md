# Prepare and verify implementation

For first software delivery, verify the [local candidate and manual testing handoff](../../overdrive/references/delivery.md#first-delivery-local-manual-testing). Record local execution evidence and report user manual testing as pending until feedback is received.

For POC work, record the [local observations, assumptions, decision rationale, and recommendation](../../overdrive/references/poc.md) in the existing task evidence. Keep hypothesis conclusions distinct from mandatory check outcomes.

## Task workspace

Inspect the branch, Git base, and staged, unstaged, and untracked files. Use a dedicated worktree when isolation is needed and authorized. Confirm its checks and required hook, capture its starting inventory before approval, and record its path and branch. Carry over approved inputs and evidence. Preserve prior worktrees and uncommitted edits for handoff.

## Implementation map

After Approve and before editing tests or production code, [build and verify the map](../../overdrive-review/references/architecture.md#build-the-implementation-map). Trace affected entry points, callers, and owning code across existing and planned components. Save the [proof](implementation-evidence.md#save-architecture-evidence) and link its Architecture tab revision in the task.

Map each applicable [architecture decision](../../overdrive-plan/references/recipes/architecture-decisions.md) to the code cards responsible for its constraint through the approved System Design nodes. Note the constraint and its verifier in the Blueprint coverage where it affects implementation.

For a [design pattern choice](../../overdrive-plan/references/recipes/design-patterns.md), identify the owning component and affected callers in the Blueprint. Note the contract and planned boundary check in coverage when they guide delivery. For a declared quality target, use the approved workload or failure conditions and record them with the result for the exact candidate.

On resume, keep the Blueprint as evidence of the approved starting inventory. Show subsequent changes in the candidate snapshot. Build a new starting map before edits under a new plan. For older receipts, refresh a stale map and retain prior snapshots. Pause and record the blocker if a required map is missing or unverifiable. If only the viewer fails, link the verified artifact and report the limitation.

Preserve prior Floorplan artifacts as historical evidence. If an already accepted roadmap or plan explicitly requires an external artifact for active work, follow its recorded amendment path before substituting the bundled map.

## Implementation exit

After GREEN, save scheduled local results for the candidate, including [named outcomes and counts](test-results.md#record-named-test-results) where required. Run [implementation exit](implementation-evidence.md#verify-implementation-exit) even with zero scheduled checks. Apply the [stage transition guardrail](../../overdrive/references/task-state.md#stage-transitions) to the result and the roadmap’s failure route. Recheck after candidate changes or when resuming live review or Quality.

## Prepare the architecture review

After implementation exit and before entering Review, [prepare review evidence](../../overdrive-review/SKILL.md#prepare-review-evidence). Save the required [architecture proof](implementation-evidence.md#save-architecture-evidence) for the exact candidate and verify its contents directly. Attempt the shared Review refresh as an audit operation. If the page is unavailable or stale, report the warning, link the verified frozen artifact, and continue to Review. After candidate changes, update the required proof and attempt the audit refresh again.
