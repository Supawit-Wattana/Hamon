# Deliver one task

Run the approved plan through Overdrive. Use the [companion loader](companions.md) for focused techniques. Verify each changed behavior and update the task record before handing off or pausing. When isolation is needed and authorized, identify the starting revision and use a dedicated worktree or task workspace. Record its location and preserve existing changes.

## Plan and Approve gate

Put the plan in the existing task record and link or reference the approved roadmap rule version. Specify required behavior, affected scope, proposed tests, exact checks and expected results, reviewer, and Git endpoint. A short checklist is enough when it covers these fields. Perform the read-only readiness check while planning and surface any missing prerequisite before asking for approval. Capture the approved scope inventory and include the plan and terms digests in the approval request. [Planning evidence](workflow-evidence.md#roadmap-review-and-approve). Default to a local commit in the plan. If the agreed endpoint is a pushed branch, open PR, or merged PR, record its target and any prerequisites. Working through Overdrive gives no independent authorization to push, open a PR, or merge.

Apply the roadmap’s Approve rules to the plan and obtain the human’s approval of this version before implementation. Record that decision and verify the task and its prerequisite handoffs against the accepted roadmap. Revise and return here if approved behavior, scope, required checks or review, or the Git endpoint changes. Return to grooming if the requested outcome or roadmap scope changes. [Approval evidence](workflow-evidence.md#roadmap-review-and-approve)

Refresh the [workspace review](workspace-review.md) when you save the approval receipt. If the task needs design review, add the versioned design evidence and present the Design tab before seeking approval of the affected behavior.

For a worktree with a [guardrail hook](guardrail-hook.md) enabled, record the same roadmap and plan versions and the human approval reference in its guardrail state. Use the approved scope to classify test and production paths. In a required worktree, activate the task using its verified receipt and release it when switching tasks or handing off. [Required guardrail mode](workflow-evidence.md#required-guardrail-mode).

## Floorplan in implementation

After the Approve gate and before editing tests or production code, invoke the installed Floorplan skill through the [companion loader](companions.md#required-floorplan-in-implementation). Use the approved task record or linked spec as input. Verify and reuse a current map, refresh a stale map, build a missing map, or create a blueprint for unbuilt work. Link the verified artifact in the existing task record.

When resuming implementation, reuse the recorded artifact if it still applies to the approved scope and relevant architecture. Call Floorplan again when the artifact is missing or stale. If it is unavailable or cannot produce a usable artifact, record the blocker and next action and pause in implementation. If the artifact is usable and its viewer cannot open, link the artifact path and record the viewer limitation. Only a task entering or resuming implementation runs this step.

## Test-first implementation

1. Design tests from the approved requirements. Write and run them before making the corresponding production-code change. Put new coverage in new test files.
2. For a defect or missing behavior, record the failing command, candidate or baseline, and the expected assertion failure. Fix test setup errors in scope and verify the actual behavioral failure. An immediate pass calls for checking whether the test exercises the requirement and whether the required behavior already exists.
3. Implement the smallest sufficient change. Rerun the new test and affected existing checks. Record passing evidence for the resulting candidate.

If the hook is enabled, record the failing run and the test file hashes before the production edit. Submit test and production changes as separate tool calls. Refresh the failing-test evidence if the proof tests change.

**Existing test files are protected.** Edit, delete, or rename one only to correct a documented conflict with an approved requirement. Cite the requirement and identify the incorrect assertion or setup. Make the smallest correction and preserve the remaining coverage. A test that expresses the approved requirement sends the fix back to production code. If the requirement is ambiguous, return to the plan or grooming for clarification.

Use the [bounded experiment playbook](experiments.md) for approved metric work. Choose Autoresearch or pstack Hillclimb through the companion loader. Run the resulting candidate through Bug Finding and Quality.

## Prepare the architecture review

After implementation and its tests, invoke [Overdrive Review](../subskills/overdrive-review/SKILL.md) in its delivery mode to prepare the architecture review for the exact candidate. Then call `review <task>` before applying Quality. If implementation changes during a fix cycle, add the new candidate and refresh the brief before another review.

## Investigation and findings

Run [Bug Finding](investigation.md#bug-finding) against the candidate. Send plausible blocking findings or unexplained failures to [Code Diagnosis](investigation.md#code-diagnosis). Use [Technical RCA](investigation.md#technical-rca) when impact, recurrence, or failure across component boundaries warrants it. Return evidence to the calling stage and evaluate all findings at the Quality gate.

## Quality gate and Git handoff

In `run` or resumed delivery, call the read-only [review procedure](commands.md) on the exact candidate and use its findings when applying the approved Quality rules. For each required check, record its command or CI reference, tested revision and relevant base, observed result, and any required reviewer decision. Missing, failed, or stale evidence stays open. Check approval still applies, every blocking finding is resolved, test-first evidence exists, and each existing test file change has the cited requirement and documented conflict. Compare against the task’s starting state so unrelated user edits are not treated as task edits. Use the approved reviewer for disputed findings. Route an implementation defect to test-first work, a material plan change to the Approve gate, and a changed roadmap goal or scope to grooming. Missing evidence saves a checkpoint. A proposed additional gate rule goes to Roadmap Review and remains a proposal until accepted.

If required checks run on a hosted branch or PR, prepare the authorized candidate during verification. Carry the gate result into the agreed Git handoff. Run Quality against the worktree for an uncommitted endpoint or against the staged index immediately before a local commit. Verify the resulting commit before proceeding to an authorized remote endpoint. Identify the tested revision or exact pre-commit tree and include the base or integration candidate when checks depend on it. Recheck evidence affected by a push, rebase, candidate change, or merge queue update. A pending endpoint remains open. Link the human decision from the current [review checkpoint](workspace-review.md#task-checkpoints) when one is recorded. When verification and the agreed endpoint are both satisfied, save and verify the handoff receipt. [Candidate and Quality](workflow-evidence.md#candidate-and-quality) · [Handoff evidence](workflow-evidence.md#verify-a-recorded-handoff)

Refresh the [workspace review](workspace-review.md) after saving new Quality or handoff evidence. Record the outcome and send the user a completion report before selecting another task. Include the change, verification, Git reference, and the next action with its owner. If the agent owns an authorized next action, proceed after reporting. If the user owns it, state the action directly. If there is no action, say so. For example: “Fixed half-unit pricing in commit `a1b2c3d`. The new rounding test failed on the baseline and passed with the fix. The pricing suite passed. I’ll pick up the next approved pricing task.”
