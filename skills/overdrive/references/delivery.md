# Deliver one task

Run the approved plan through Overdrive. Verify each changed behavior and apply the [stage transition guardrail](task-state.md#stage-transitions) before advancing or starting recovery work.

## Task workspace

Inspect the branch, Git base, and staged, unstaged, and untracked files. Use a dedicated worktree when isolation is needed and authorized. Confirm its checks and required hook, capture its starting inventory before approval, and record its path and branch. Carry over approved inputs and evidence. Preserve prior worktrees and uncommitted edits for handoff.

### Recover after a base change or plan amendment

1. Pause delivery. Record the prior plan, base, worktree, candidate or exact commit, and evidence links. Preserve the existing worktree and inventory. For a commit already at handoff, try verifying that exact commit before considering a new base.
2. Compare the prior inventory and current diff. Identify task-owned work to carry forward and overlapping user edits. For test-first replay, prepare an isolated worktree at the intended base with the carried production change set aside. For edits already present at the new starting point, name the exact paths and request explicit adoption if those edits should enter the new candidate. [Inventory and adoption](workflow-evidence.md#plan-approval)
3. Capture the intended starting inventory and present the amended plan with its carry-forward choices. Route changed scope or requirements to Roadmap Review first. Once approved, bind the new receipt and build its Blueprint before applying task edits. Keep the earlier receipt and artifacts at their original paths.
4. Replay the approved test on the new baseline, save the observed RED for the new terms, and reapply the approved production delta. Run the required checks and review the resulting candidate. If a protected test needs changing, follow the requirement-conflict rule. If the expected baseline failure cannot be demonstrated, record that gap and route it through Approve or the applicable legacy procedure. [Test-first and legacy evidence](workflow-evidence.md#legacy-evidence)

## Plan and Approve gate

For a draft intended only for review, follow [Paper-only plans](#paper-only-plans) before requesting approval for execution.

If remaining work exceeds 60 active minutes, preserve the checkpoint and propose a [split at Roadmap Review](grooming.md#split-tasks-that-exceed-one-hour).

1. In the task record, reference the accepted roadmap, record [Context sources](task-state.md#context-sources), and [version the draft](task-state.md#draft-and-approved-versions). Specify required behavior, scope, [test design and counts](test-design.md), exact checks and expected results, reviewer, and Git endpoint. Use the roadmap’s Quality rule IDs, targets, and enforcement points. Default to a local commit. For a hosted endpoint, record its target and prerequisites and verify authorization to push, open a PR, or merge.
2. [Check readiness and capture the starting inventory](workflow-evidence.md#plan-approval). Surface missing prerequisites before review. If grooming identifies a system design review or the roadmap requires a Design decision, [prepare and present the design](workspace-review.md#prepare-the-system-design-review). Bind its structured traces to planned test IDs under the cited Quality rules. Carry in-scope rollout, rollback, and monitoring into the plan. [Attach the artifact proof and any required Design decision](workflow-evidence.md#plan-approval) before computing terms. A request for changes starts a new Design revision.
3. Apply the declared Approve rules and present the exact draft in [Plan Review](workspace-review.md#plan-review) with its plan and terms digests. After human approval, [bind the receipt to the checkpoint](workflow-evidence.md#plan-approval), verify the accepted roadmap and prerequisite handoffs, and refresh the review page.

Hold the saved stage while seeking approval for changed plan behavior, scope, checks, review, or Git endpoint. Use [Roadmap Review](grooming.md#roadmap-review) for changed roadmap outcomes, scope, or gate rules, including Quality thresholds, measurement, and timing.

When a [guardrail hook](guardrail-hook.md) is enabled, bind the same roadmap, plan, and approval in its state. Classify tests and production paths from the approved scope. In [required mode](workflow-evidence.md#required-guardrail-mode), activate the verified receipt before advancing into Implementation. Release it at handoff or task switch.

### Paper-only plans

Set `plan.paperOnly: true` in the draft workflow receipt. For an initial plan use `plan/paused`. For an amendment pause the saved stage. Record the blocker, next action, and owner, then present the exact draft for review and leave its execution approval open.

When the owner authorizes delivery, verify roadmap acceptance, prerequisite handoffs, and applicable Approve requirements. Remove the flag from the delivery draft, follow the [version rules](task-state.md#draft-and-approved-versions), and recompute the terms. Record approval of the exact delivery version, then bind its receipt and set the saved stage to `pending`. Verify with `workflow.mjs approval` before activation or the Blueprint. If verification fails, record the reason and keep the checkpoint paused or blocked. Begin authorized execution with the Blueprint.

## Implementation map

After Approve and before editing tests or production code, [build and verify the map](../subskills/overdrive-review/references/architecture.md#build-the-implementation-map). Trace affected entry points, callers, and owning code across existing and planned components. Save the [proof](workflow-evidence.md#save-architecture-evidence) and link its Architecture tab revision in the task.

On resume, keep the Blueprint as evidence of the approved starting inventory. Show subsequent changes in the candidate snapshot. Build a new starting map before edits under a new plan. For older receipts, refresh a stale map and retain prior snapshots. Pause and record the blocker if a required map is missing or unverifiable. If only the viewer fails, link the verified artifact and report the limitation.

Preserve prior Floorplan artifacts as historical evidence. If an already accepted roadmap or plan explicitly requires an external artifact for active work, follow its recorded amendment path before substituting the bundled map.

## Test-first implementation

1. After the pre-edit map, confirm approved outcomes, layers, and verifiers. [Route coverage changes to the owning review](test-design.md#freeze-the-denominators-before-approve).
2. Write the approved tests first, starting with any missing happy-path coverage. Run them on the baseline before the corresponding production edit. Put new coverage in new test files. Save [RED for the approved assertion](test-design.md#record-named-test-results). Fix setup errors in scope and rerun. If a baseline test already proves the requirement, record the evidence and leave that behavior alone.
3. After verified RED, [implement](#choose-the-implementation) and make the approved tests pass. Run new tests, affected existing checks, and applicable feature checks. Rerun them after refactoring and save results for the current candidate.

If the hook is enabled, record the failing run and the test file hashes before the production edit. Submit test and production changes as separate tool calls. Refresh the failing-test evidence if the proof tests change.

**Existing test files are protected.** Edit, delete, or rename one only to correct a documented conflict with an approved requirement. Cite the requirement and identify the incorrect assertion or setup. Make the smallest correction and preserve the remaining coverage. Fix production code when the test expresses the approved requirement. If the requirement is ambiguous, hold the saved stage and ask for clarification through Plan Review or Roadmap Review.

Use the bundled [bounded experiment playbook](experiments.md) for approved metric work. Run the resulting candidate through Bug Finding and Quality.

### Choose the implementation

Follow the affected path and its callers from the implementation map. Use the first option that meets the approved behavior and fits the architecture.

1. Reuse behavior already implemented on another path in the repository.
2. Extend the layer, type, or helper that owns the behavior.
3. Use a standard library or platform capability, or a dependency the repository already uses.
4. Add the smallest readable change at the owning layer. Refactor within scope if the current structure prevents clear ownership.

Judge simplicity by how much code and behavior the project has to maintain. Preserve applicable validation, security, accessibility, data integrity, failure handling, and compatibility. Use the existing approval routes for changes to the plan or roadmap.

## Implementation exit

After GREEN, save scheduled local results for the candidate, including [named outcomes and counts](test-design.md#record-named-test-results) where required. Run [implementation exit](workflow-evidence.md#verify-implementation-exit) even with zero scheduled checks. Apply the [stage transition guardrail](task-state.md#stage-transitions) to the result and the roadmap’s failure route. Recheck after candidate changes or when resuming live review or Quality.

## Prepare the architecture review

After implementation exit and before entering Review, use [Overdrive Review](../subskills/overdrive-review/SKILL.md) in delivery mode. Save the required [architecture proof](workflow-evidence.md#save-architecture-evidence) for the exact candidate and ensure the shared Review page has that revision. Refresh the review and proof after candidate changes.

## Investigation and findings

Use the findings from the candidate review. Send plausible blocking findings or unexplained failures to [Code Diagnosis](investigation.md#code-diagnosis). Use [Technical RCA](investigation.md#technical-rca) when impact, recurrence, or failure across component boundaries warrants it. Save [candidate-bound findings and their dispositions](workflow-evidence.md#record-candidate-findings) before Quality.

## Quality gate and Git handoff

1. In live delivery, call `review <task>` on the exact candidate. Verify current approval, resolved blocking findings, applicable RED, and documented corrections to protected tests. Compare with the starting inventory and send disputed findings to the approved reviewer. Save the candidate and checks in the checkpoint, then refresh and share its [Architecture revision](workspace-review.md#review-ui-guardrails). Refresh after saving a new decision or changing the checkpoint evidence before running pre-commit or Quality.
2. Save the verifier, tested revision and relevant base, observed result, and any required human decision. Record the measured value and unit or denominator for quantitative checks. For a worktree endpoint, run final Quality on that candidate. For a Git or hosted endpoint, run pre-commit on the staged candidate. Use the [JSON checkpoint writer](task-state.md#record-a-checkpoint) to promote the verified candidate. It generates `.overdrive/review/handoff/<TASK-ID>.md` before saving Handoff. Keep the report local. If the write fails, hold Quality and resolve the reported blocker. Create the authorized commit and record its full ID. Use `handoff / pending` for hosted checks and record the check link and next owner. [Candidate and Quality](workflow-evidence.md#candidate-and-quality)
3. Run final Quality on the exact commit once required hosted checks and decisions are available. Reverify after candidate, base, or integration changes and apply the declared failure route. Save and verify the agreed endpoint receipt before recording `done/done`. The JSON writer updates the local report with the verified result. [Handoff verification](workflow-evidence.md#verify-a-recorded-handoff)
4. Refresh the [workspace review](workspace-review.md). Report the change, verification, Git reference, and next action and owner before selecting another task. Continue an authorized agent-owned next action after the report. If nothing remains, say so.
