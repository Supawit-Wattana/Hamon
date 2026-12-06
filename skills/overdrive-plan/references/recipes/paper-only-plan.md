# Paper-only plans

**Use when** preparing a review-only plan, or when its owner later authorizes promotion for delivery.

**Inputs.** Read the roadmap and its rules, the current plan or draft, any checkpoint, and the current owner direction.

## Procedure

Set `plan.paperOnly: true` in the draft workflow receipt. For an initial plan use `plan/paused`. For an amendment pause the saved stage. Record the blocker, next action, and owner, then present the exact draft for review and leave its execution approval open.

When the owner authorizes delivery, verify roadmap acceptance, prerequisite handoffs, and applicable Approve requirements. Remove the flag from the delivery draft, follow the [version rules](../../../overdrive/references/task-state.md#draft-and-approved-versions), and recompute the terms. Record approval of the exact delivery version, then bind its receipt and set the checkpoint status to `pending`.

## Verify

Check that the draft carries the paper-only marker and remains paused. For promotion, run `workflow.mjs approval` before activation or the Blueprint. If verification fails, record the reason and keep the checkpoint paused or blocked.

## Stop

Stop review-only work at the draft review. After promotion, report the verified approval and route separately authorized implementation through the Blueprint.
