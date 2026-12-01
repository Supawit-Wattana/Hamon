# Deliver one task

Run the approved plan through Overdrive. Verify each changed behavior and update the task record before handing off or pausing.

## Task workspace

Inspect the branch, Git base, and staged, unstaged, and untracked files. Use a dedicated worktree when isolation is needed and authorized. Confirm its checks and required hook, capture its starting inventory before approval, and record its path and branch. Carry over approved inputs and evidence. Preserve prior worktrees and uncommitted edits for handoff.

## Plan and Approve gate

If remaining work exceeds 60 active minutes, preserve the checkpoint and propose a [split at Roadmap Review](grooming.md#split-tasks-that-exceed-one-hour).

1. In the task record, reference the accepted roadmap and [version the draft](task-state.md#draft-and-approved-versions). Specify required behavior, scope, [test design and counts](test-design.md), exact checks and expected results, reviewer, and Git endpoint. Use the roadmap’s Quality rule IDs, targets, and enforcement points. Default to a local commit. For a hosted endpoint, record its target and prerequisites and verify authorization to push, open a PR, or merge.
2. [Check readiness and capture the starting inventory](workflow-evidence.md#plan-approval). Surface missing prerequisites before review. If Design approval is required, [freeze and present the design](workspace-review.md#design-snapshots) and attach the designated reviewer's decision and artifact proofs before computing plan terms. A request for changes starts a new Design revision.
3. Apply the declared Approve rules and present the exact plan and terms digests. After human approval, [bind the receipt to the checkpoint](workflow-evidence.md#plan-approval), verify the accepted roadmap and prerequisite handoffs, and refresh the review page.

Return here for changed plan behavior, scope, checks, review, or Git endpoint. Return to [Roadmap Review](grooming.md#roadmap-review) for changed roadmap outcomes, scope, or gate rules, including Quality thresholds, measurement, and timing.

When a [guardrail hook](guardrail-hook.md) is enabled, bind the same roadmap, plan, and approval in its state. Classify tests and production paths from the approved scope. In [required mode](workflow-evidence.md#required-guardrail-mode), activate the verified receipt and release it at handoff or task switch.

## Implementation map

After Approve and before editing tests or production code, [build and verify the map](../subskills/overdrive-review/references/architecture.md#build-the-implementation-map). Trace affected entry points, callers, and owning code across existing and planned components. Save the [proof](workflow-evidence.md#save-architecture-evidence) and link its Architecture tab revision in the task.

On resume, keep the schema 3 map as evidence of the approved starting inventory. Show subsequent changes in the candidate snapshot. Build a new starting map before edits under a new plan. For older receipts, refresh a stale map and retain prior snapshots. Pause and record the blocker if a required map is missing or unverifiable. If only the viewer fails, link the verified artifact and report the limitation.

Preserve prior Floorplan artifacts as historical evidence. If an already accepted roadmap or plan explicitly requires an external artifact for active work, follow its recorded amendment path before substituting the bundled map.

## Test-first implementation

1. After the pre-edit map, confirm approved outcomes, layers, and verifiers. [Route coverage changes to the owning review](test-design.md#freeze-the-denominators-before-approve).
2. Write the approved tests first, starting with any missing happy-path coverage. Run them on the baseline before the corresponding production edit. Put new coverage in new test files. Save [RED for the approved assertion](test-design.md#record-named-test-results). Fix setup errors in scope and rerun. If a baseline test already proves the requirement, record the evidence and leave that behavior alone.
3. After verified RED, [implement](#choose-the-implementation) and make the approved tests pass. Run new tests, affected existing checks, and applicable feature checks. Rerun them after refactoring and save results for the current candidate.

If the hook is enabled, record the failing run and the test file hashes before the production edit. Submit test and production changes as separate tool calls. Refresh the failing-test evidence if the proof tests change.

**Existing test files are protected.** Edit, delete, or rename one only to correct a documented conflict with an approved requirement. Cite the requirement and identify the incorrect assertion or setup. Make the smallest correction and preserve the remaining coverage. A test that expresses the approved requirement sends the fix back to production code. If the requirement is ambiguous, return to the plan or grooming for clarification.

Use the bundled [bounded experiment playbook](experiments.md) for approved metric work. Run the resulting candidate through Bug Finding and Quality.

### Choose the implementation

Follow the affected path and its callers from the implementation map. Use the first option that meets the approved behavior and fits the architecture.

1. Reuse behavior already implemented on another path in the repository.
2. Extend the layer, type, or helper that owns the behavior.
3. Use a standard library or platform capability, or a dependency the repository already uses.
4. Add the smallest readable change at the owning layer. Refactor within scope if the current structure prevents clear ownership.

Judge simplicity by how much code and behavior the project has to maintain. Preserve applicable validation, security, accessibility, data integrity, failure handling, and compatibility. Use the existing approval routes for changes to the plan or roadmap.

## Implementation exit

After GREEN, save scheduled local results for the candidate, including [named outcomes and counts](test-design.md#record-named-test-results) where required. Run [implementation exit](workflow-evidence.md#verify-implementation-exit) even with zero scheduled checks. Advance on a verified result. Follow the roadmap’s failure route for missing, stale, or failed evidence. Keep the task at implementation until resolved or reapproved, with the result, next action, and owner recorded. Recheck after candidate changes or when resuming live review or Quality.

## Prepare the architecture review

Use [Overdrive Review](../subskills/overdrive-review/SKILL.md) in delivery mode. Save the [architecture proof](workflow-evidence.md#save-architecture-evidence) for the exact candidate. Refresh the review and proof after candidate changes.

## Investigation and findings

Use the findings from the candidate review. Send plausible blocking findings or unexplained failures to [Code Diagnosis](investigation.md#code-diagnosis). Use [Technical RCA](investigation.md#technical-rca) when impact, recurrence, or failure across component boundaries warrants it. Save [candidate-bound findings and their dispositions](workflow-evidence.md#record-candidate-findings) before Quality.

## Quality gate and Git handoff

1. In live delivery, call `review <task>` on the exact candidate. Verify current approval, resolved blocking findings, applicable RED, and documented corrections to protected tests. Compare with the starting inventory to identify unrelated user edits. Send disputed findings to the approved reviewer.
2. [Verify Quality](workflow-evidence.md#candidate-and-quality). Save the verifier, tested revision and relevant base, observed result, and required human decision. For quantitative checks, include the value and unit or denominator and compare it with the accepted target under the declared conditions. Keep missing, failed, or stale evidence open and checkpoint the blocker. Send defects to test-first work, material plan changes to Approve, and roadmap changes to Roadmap Review.
3. For a worktree endpoint, verify Quality on the worktree. For a commit, verify the staged index immediately before committing and verify the exact resulting commit before remote handoff. Prepare any hosted candidate needed for authorized checks, and reverify affected evidence after candidate, base, push, or merge-queue changes. Keep the checkpoint open until the authorized endpoint is verified. [Save and verify the handoff receipt](workflow-evidence.md#verify-a-recorded-handoff), including the recorded human decision where applicable.
4. Refresh the [workspace review](workspace-review.md) after saving Quality or handoff evidence. Report the change, verification, Git reference, and next action and owner before selecting another task. Continue an authorized agent-owned next action after the report. If nothing remains, say so.
