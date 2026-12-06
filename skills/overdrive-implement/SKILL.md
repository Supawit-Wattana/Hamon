---
name: overdrive-implement
description: Use when Overdrive is authorized to implement an approved plan or recover implementation evidence at a saved checkpoint.
---

# Overdrive Implement

Start with the task checkpoint, executing worktree and Git base, and any existing implementation evidence. If the base or plan has changed, use [Recover implementation](references/recipes/recover-implementation.md) to pause and reconcile the existing evidence.

Before editing, verify the [workspace layout](../overdrive-workspace-setup/SKILL.md#check-the-workspace-version), [live approval of the exact plan](../overdrive/references/approval-evidence.md#plan-approval), [stage readiness](../overdrive/references/task-state.md#stage-transitions), and any required guardrail, including on direct invocation. If a prerequisite fails, stop with the blocker and its owner. Build or verify the pre-edit [Blueprint](references/implementation.md#implementation-map).

For approved implementation or test-first replay, use [Test-first implementation](references/recipes/test-first.md). Design from the approved test plan, write tests first, and verify the expected RED before the corresponding production edit. Change a protected test only for a documented conflict with an approved requirement. [Save passing results](references/implementation-evidence.md#verify-implementation-exit) for the exact candidate and verify [implementation exit](references/implementation.md#implementation-exit).

Once implementation exit verifies, [prepare review evidence](../overdrive-review/SKILL.md#prepare-review-evidence) for the exact candidate. Advance through the checkpoint writer when Review is ready. If blocked, preserve the saved stage. Use the command's delivery route for subsequent Review, Quality, and Handoff. [Report the outcome](../overdrive/references/task-state.md#report-the-outcome).

For a worked example, see the [CSV test-first example](examples/csv-date-range.md).
