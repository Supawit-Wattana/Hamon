# Deliver one task

Run the approved plan through Overdrive. Verify each changed behavior and update the task record before handing off or pausing.

## Task workspace

Inspect the current branch, Git base, and staged, unstaged, and untracked files before choosing the workspace. When isolation is needed and authorized, use a dedicated Git worktree at the intended base. Verify that it can run the required checks and that any required hook is configured there. If it has a different path or base, capture the starting inventory in that worktree before approval. Record its path and branch. Carry over only approved inputs and task evidence. Keep previous worktrees and uncommitted changes available for handoff.

## Plan and Approve gate

If planning or delivery reveals that the remaining approved outcome takes more than 60 minutes of active work, return to [grooming to split the work](grooming.md#split-tasks-that-exceed-one-hour). Keep the current checkpoint and use Roadmap Review to accept the split before acting on it.

Put the plan in the existing task record and link or reference the approved roadmap rule version. Specify required behavior, affected scope, proposed tests, exact checks and expected results, reviewer, and Git endpoint. A short checklist is enough when it covers these fields. Perform the read-only readiness check while planning and surface any missing prerequisite before asking for approval. Capture the approved scope inventory and include the plan and terms digests in the approval request. [Planning evidence](workflow-evidence.md#roadmap-review-and-approve). Default to a local commit in the plan. If the agreed endpoint is a pushed branch, open PR, or merged PR, record its target and any prerequisites. Working through Overdrive gives no independent authorization to push, open a PR, or merge.

If the roadmap requires Design approval, [freeze the design revision](workspace-review.md#design-snapshots), present it in the Design tab, and obtain the roadmap's designated reviewer's approval. Attach both proofs before generating the plan terms digest. A request for changes returns to Design Review with a new revision.

Apply the roadmap’s Approve rules to the plan and obtain the human’s approval of this version before implementation. Record the decision and point the task checkpoint at its approved receipt before running live approval. Verify the task and prerequisite handoffs against the accepted roadmap. Revise and return here if approved behavior, scope, required checks or review, or the Git endpoint changes. Return to grooming if the requested outcome or roadmap scope changes. Refresh the workspace review after saving approval. [Approval evidence](workflow-evidence.md#roadmap-review-and-approve)

Carry the roadmap's [Quality rule IDs, targets, and enforcement points](grooming.md#quality-gate-metrics) into the plan. [Design and count the required tests](test-design.md) in the versioned plan before presenting it for approval. Use the rule ID for each required check with a verifier. The test-first guardrails use RED and test protection evidence. Route proposed threshold, measurement, or timing changes to Roadmap Review.

For a worktree with a [guardrail hook](guardrail-hook.md) enabled, record the same roadmap and plan versions and the human approval reference in its guardrail state. Use the approved scope to classify test and production paths. In a required worktree, activate the task using its verified receipt and release it when switching tasks or handing off. [Required guardrail mode](workflow-evidence.md#required-guardrail-mode).

## Implementation map

After Approve and before editing tests or production code, [build and verify the bundled implementation map](../subskills/overdrive-review/references/architecture.md#build-the-implementation-map). Map existing source, planned components, or both. Save the [artifact proof](workflow-evidence.md#save-architecture-evidence) and link the Architecture tab revision in the task record.

Use the map to trace the affected entry point, its relevant callers, and the code that owns the behavior.

On resume, keep the schema 3 map as evidence of the approved starting inventory. Show subsequent changes in the candidate snapshot. Build a new starting map before edits under a new plan. For older receipts, refresh a stale map and retain prior snapshots. Pause and record the blocker if a required map is missing or unverifiable. If only the viewer fails, link the verified artifact and report the limitation.

Preserve prior Floorplan artifacts as historical evidence. If an already accepted roadmap or plan explicitly requires an external artifact for active work, follow its recorded amendment path before substituting the bundled map.

## Test-first implementation

1. Check the approved test design after building the pre-edit map. Confirm the expected outcomes, test layers, and planned verifier for the behavior being changed. [Resolve gaps through the owning review](test-design.md#freeze-the-denominators-before-approve).
2. Write the approved tests first, starting with any missing happy-path coverage. Run them on the baseline before the corresponding production edit. Put new coverage in new test files. Save [RED for the approved assertion](test-design.md#record-named-test-results). Fix setup errors in scope and rerun. If a baseline test already proves the requirement, record the evidence and leave that behavior alone.
3. After verifying RED, [choose the implementation](#choose-the-implementation) and make the approved tests pass. Keep the behavior easy to exercise through the approved test layer. Run the new tests and affected existing checks, then rerun them after any in-scope refactor. Run the approved feature checks when user-visible behavior spans components. Record the passing results for the current candidate.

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

After GREEN, run the approved local verifiers scheduled before candidate review. Save candidate-bound results, including [named test outcomes](test-design.md#record-named-test-results) and the passing count where applicable. Run the [implementation exit helper](workflow-evidence.md#verify-implementation-exit) even when no local check is scheduled. Advance when it verifies the worktree.

For failed, missing, or stale evidence, follow the roadmap rule's route. Keep the checkpoint in implementation until the blocker is resolved or the human approves a revised plan or roadmap. Record the observed result, next action, and owner. Recheck the exit after candidate changes and when resuming a live review or Quality checkpoint.

## Prepare the architecture review

Use [Overdrive Review](../subskills/overdrive-review/SKILL.md) in delivery mode. Save the [architecture proof](workflow-evidence.md#save-architecture-evidence) for the exact candidate. Refresh the review and proof after candidate changes.

## Investigation and findings

Use the findings from the candidate review. Send plausible blocking findings or unexplained failures to [Code Diagnosis](investigation.md#code-diagnosis). Use [Technical RCA](investigation.md#technical-rca) when impact, recurrence, or failure across component boundaries warrants it. Bring new investigation evidence back to the Quality gate.

## Quality gate and Git handoff

In `run` or resumed delivery, call `review <task>` on the exact candidate before applying the approved Quality rules. For each required check, record its command or CI reference, tested revision and relevant base, observed result, and any required reviewer decision. Missing, failed, or stale evidence stays open. Check approval still applies, every blocking finding is resolved, test-first evidence exists, and each existing test file change has the cited requirement and documented conflict. Compare against the task’s starting state to identify unrelated user edits. Use the approved reviewer for disputed findings. Route an implementation defect to test-first work, a material plan change to the Approve gate, and a changed roadmap goal or scope to grooming. Save a checkpoint when evidence is missing. Send proposed gate rules to Roadmap Review for acceptance.

For each [quantitative target](grooming.md#quality-gate-metrics) declared in the accepted roadmap, record the observed value and unit or denominator with the candidate's check evidence. Compare it with the approved threshold under the declared conditions and apply the rule's recorded outcome and failure route.

If required checks run on a hosted branch or PR, prepare the authorized candidate during verification. Carry the gate result into the agreed Git handoff. Run Quality against the worktree for an uncommitted endpoint or against the staged index immediately before a local commit. Verify the resulting commit before proceeding to an authorized remote endpoint. Identify the tested revision or exact pre-commit tree and include the base or integration candidate when checks depend on it. Recheck evidence affected by a push, rebase, candidate change, or merge queue update. A pending endpoint remains open. Link the human decision from the current [review checkpoint](workspace-review.md#task-checkpoints) when one is recorded. When verification and the agreed endpoint are both satisfied, save and verify the handoff receipt. [Candidate and Quality](workflow-evidence.md#candidate-and-quality) · [Handoff evidence](workflow-evidence.md#verify-a-recorded-handoff)

Refresh the [workspace review](workspace-review.md) after saving new Quality or handoff evidence. Record the outcome and send the user a completion report before selecting another task. Include the change, verification, Git reference, and the next action with its owner. If the agent owns an authorized next action, proceed after reporting. If the user owns it, state the action directly. If there is no action, say so. For example: “Fixed half-unit pricing in commit `a1b2c3d`. The new rounding test failed on the baseline and passed with the fix. The pricing suite passed. I’ll pick up the next approved pricing task.”
