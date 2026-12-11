# Deliver one task

Legacy task reference. For milestone records, use [milestone delivery](milestone-workflow.md). Choose the route by record type.

Run the approved plan through Overdrive. Verify each changed behavior and apply the [stage transition guardrail](task-state.md#stage-transitions) before advancing or starting recovery work.

## First delivery: local manual testing

The first software delivery is a runnable candidate on the user's local machine for the user to test manually. Carry this boundary from Hamon's deployment direction into the first roadmap milestone and task plans.

- Include the accepted user flows and only the local dependencies needed to exercise them. Reuse the existing stack and local run path where suitable.
- Keep remote hosting, staging or production deployment, cloud provisioning, and additional release infrastructure outside this first milestone. Capture later delivery needs for a separately approved phase after local feedback.
- Plan local setup and start/stop commands, the local URL or CLI entry point, required local configuration and test data, manual test steps with expected results, and known limitations. Size these instructions to the product.
- Retain TDD and applicable Quality checks. Demonstrate the candidate runs locally and bind results to that candidate. Record user manual testing as pending until the user reports its outcome; follow any required Quality decision before claiming acceptance.
- Present the local candidate and test guide, then wait for the user's feedback. Fix failures against accepted behavior through the existing recovery path; route changed requirements through Hamon and Spin.

Local delivery does not select a Git endpoint or authorize additional Git operations. Follow the endpoint already approved in the plan. Preserve existing receipts; a conflicting accepted roadmap or plan needs its normal amendment rather than a silent rewrite.

Use [evidence roles](evidence-roles.md) throughout delivery. Missing or stale shared Review projections and generated handoff summaries are nonblocking audit diagnostics; keep current authorization, result, and candidate checks intact.

## Task workspace

See [Task workspace](../../overdrive-implement/references/implementation.md#task-workspace).

### Recover after a base change or plan amendment

See [Recover after a base change or plan amendment](../../overdrive-implement/references/recipes/recover-implementation.md#recover-after-a-base-change-or-plan-amendment).

## Plan and Approve gate

See [Plan and Approve gate](../../overdrive-plan/references/recipes/delivery-plan.md#plan-and-approve-gate).

### Paper-only plans

See [Paper-only plans](../../overdrive-plan/references/recipes/paper-only-plan.md#paper-only-plans).

## Implementation map

See [Implementation map](../../overdrive-implement/references/implementation.md#implementation-map).

## Test-first implementation

See [Test-first implementation](../../overdrive-implement/references/recipes/test-first.md#test-first-implementation).

### Choose the implementation

See [Choose the implementation](../../overdrive-implement/references/recipes/test-first.md#choose-the-implementation).

## Implementation exit

See [Implementation exit](../../overdrive-implement/references/implementation.md#implementation-exit).

## Prepare the architecture review

See [Prepare the architecture review](../../overdrive-implement/references/implementation.md#prepare-the-architecture-review).

## Investigation and findings

Use the findings from the candidate review. Send plausible blocking findings or unexplained failures to [Code Diagnosis](investigation.md#code-diagnosis). Use [Technical RCA](investigation.md#technical-rca) when impact, recurrence, or failure across component boundaries warrants it. Save [candidate-bound findings and their dispositions](quality-evidence.md#record-candidate-findings) before Quality.

## Quality gate and Git handoff

Use [Verify Quality](#verify-quality) to verify and promote a candidate. Resume a saved Handoff at [Complete Git handoff](#complete-git-handoff).

## Verify Quality

1. Use the candidate review for the exact current candidate. Run `review <task>` when no matching audit exists. Verify current approval, resolved blocking findings, applicable RED, and documented corrections to protected tests. Compare with the starting inventory and send disputed findings to the approved reviewer.
2. Save the candidate and checks in the checkpoint. Refresh and share its [Architecture revision](review-cli.md#review-ui-guardrails). Save the verifier, tested revision and relevant base, observed result, and any required human decision. Record the measured value and unit or denominator for quantitative checks. Refresh after a decision or a checkpoint evidence change.
3. Run final Quality on the current worktree for a worktree endpoint, or run pre-commit on the staged candidate for a Git endpoint. Use the [JSON checkpoint writer](task-state.md#record-a-checkpoint) to promote the verified candidate. It generates the local `.hamon/review/handoff/<TASK-ID>.md` before saving Handoff. If only the generated audit report fails, retain the verified transition and report the audit warning. Failures in the required action citations or results still hold the affected transition. [Candidate and Quality](quality-evidence.md#candidate-and-quality)

## Complete Git handoff

1. Start from the saved workflow, candidate, checks, commit if present, and approved endpoint. If a matching receipt already verifies, reconcile the checkpoint to that receipt. Reuse a saved commit after verifying its candidate digest against the checkpoint.
2. If the approved endpoint needs a commit and the checkpoint has none, inspect Git for an interrupted handoff. Adopt an existing commit only when the approved base and candidate digest verify. When the worktree still has the staged candidate at the approved base, rerun pre-commit and create the authorized commit once. Save its full ID. An unexplained revision or candidate change needs reconciliation at Handoff.
3. For hosted checks, keep `handoff / pending` with the saved commit, check link, and next owner. Verify the check result for that exact commit. Run final Quality on the exact saved commit or worktree candidate as applicable, once the required checks and decisions are available. Follow the declared recovery route after a failed check or a changed candidate, base, or integration.
4. Verify the [endpoint receipt](handoff-evidence.md#verify-a-recorded-handoff) before recording `done/done`. The JSON writer updates the local report. Refresh the [workspace review](../../overdrive-review/references/workspace-review.md) and [report the outcome](task-state.md#report-the-outcome) with its verified Git reference before selecting another task.
