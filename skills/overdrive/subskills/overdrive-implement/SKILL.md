---
name: overdrive-implement
description: Use when Overdrive is authorized to implement an approved plan or recover implementation evidence at a saved checkpoint.
---

# Overdrive Implement

Start with the exact approved plan, task checkpoint, executing worktree and Git base, and any existing implementation evidence. Verify [stage readiness](../../references/task-state.md#stage-transitions) and any required guardrail before editing. Build or verify the pre-edit [Blueprint](../../references/delivery.md#implementation-map).

Follow [test-first implementation](../../references/delivery.md#test-first-implementation). Design from the approved test plan, write tests first, and verify the expected RED before the corresponding production edit. Change a protected test only for a documented conflict with an approved requirement. Save passing results for the exact candidate and verify [implementation exit](../../references/delivery.md#implementation-exit).

Once implementation exit verifies, load [Overdrive Review](../overdrive-review/SKILL.md) in delivery mode to prepare the required Architecture evidence. Advance through the checkpoint writer when Review is ready. If blocked, preserve the saved stage and report the next action and owner. Use the command's delivery route for subsequent Review, Quality, and Handoff.
