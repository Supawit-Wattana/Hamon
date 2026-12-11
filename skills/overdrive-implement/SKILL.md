---
name: overdrive-implement
description: Use when Overdrive is authorized to implement an approved plan or recover implementation evidence at a saved checkpoint.
---

# Overdrive Implement

Apply the [shared guardrail contract](../spin/references/guardrails.md) across stages and skill switches. Read it once per working context and reuse it when already loaded.

For a milestone plan, follow [execution through the governing plan](../overdrive/references/milestone-workflow.md#execute-tasks-through-the-plan). Start an eligible child, bind fresh RED/GREEN to its retained baseline and epoch, and finish it with actual results. One milestone candidate passes Review, Quality and local handoff after the required work verifies. The task workflow below is the legacy route.

Start with the task checkpoint, executing worktree and Git base, and any existing implementation evidence. If the base or plan has changed, use [Recover implementation](references/recipes/recover-implementation.md) to pause and reconcile the existing evidence.

Before editing, verify the [workspace layout](../spin-workspace-setup/SKILL.md#check-the-workspace-version), [live approval of the exact plan](../overdrive/references/approval-evidence.md#plan-approval), [stage readiness](../overdrive/references/task-state.md#stage-transitions), and any required guardrail, including on direct invocation. If a prerequisite fails, stop with the blocker and its owner. Build or verify the pre-edit [Blueprint](references/implementation.md#implementation-map).

For approved implementation or test-first replay, use [Test-first implementation](references/recipes/test-first.md). Design from the approved test plan, write tests first, and verify the expected RED before the corresponding production edit. Append approved coverage while preserving existing test bytes and mode; rewriting a protected assertion requires a documented conflict with an approved requirement. [Save passing results](references/implementation-evidence.md#verify-implementation-exit) for the exact candidate and verify [implementation exit](references/implementation.md#implementation-exit).

For a failed or incomplete check, [classify the observed result and scope recovery](../overdrive/references/verification-flow.md#classify-the-observed-result). Restore an approved verifier's environment within existing authority; preserve missing required results and continue independent work.

Once implementation exit verifies, [prepare review evidence](../overdrive-review/SKILL.md#prepare-review-evidence) for the exact candidate. Advance through the checkpoint writer when Review is ready. If blocked, preserve the saved stage. Use the command's delivery route for subsequent Review, Quality, and Handoff. [Report the outcome](../overdrive/references/task-state.md#report-the-outcome).

For a worked example, see the [CSV test-first example](examples/csv-date-range.md).
