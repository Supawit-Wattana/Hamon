# Plan and Approve gate

**Use when** preparing a delivery plan or seeking approval for changed plan terms.

**Inputs.** Load the accepted roadmap proof, its declared rules, relevant prerequisite receipts, and any current plan and checkpoint.

## Procedure

For a draft intended only for review, follow [Paper-only plans](paper-only-plan.md) before requesting approval for execution.

If remaining work exceeds 60 active minutes, preserve the checkpoint and propose a [split at Roadmap Review](../../../overdrive-grind/references/task-breakdown.md#split-tasks-that-exceed-one-hour).

1. In the task record, reference the accepted roadmap and record [Context sources](../../../overdrive/references/task-state.md#context-sources). Use the [ID helper](../../../overdrive/references/task-state.md#naming) for the first plan or a new amendment and [keep the version across draft rounds](../../../overdrive/references/task-state.md#draft-and-approved-versions). Specify required behavior, scope, [test design and counts](../test-design.md), exact checks and expected results, reviewer, and Git endpoint. Use the roadmap’s Quality rule IDs, targets, and enforcement points. Default to a local commit. For a hosted endpoint, record its target and prerequisites and verify authorization to push, open a PR, or merge.
2. [Check readiness and capture the starting inventory](../../../overdrive/references/approval-evidence.md#plan-approval). Surface missing prerequisites before review. If grooming identifies a system design review or the roadmap requires a Design decision, [prepare and present the design](../system-design.md#prepare-the-system-design-review). Bind its structured traces to planned test IDs under the cited Quality rules. Carry in-scope rollout, rollback, and monitoring into the plan. [Attach the artifact proof and any required Design decision](../../../overdrive/references/approval-evidence.md#plan-approval) before computing terms. A request for changes starts a new Design revision.
3. Apply the declared Approve rules and present the exact draft in [Plan Review](../../../overdrive-review/references/plan-review.md#plan-review) with its plan and terms digests. After human approval, [bind the receipt to the checkpoint](../../../overdrive/references/approval-evidence.md#plan-approval), verify the accepted roadmap and prerequisite handoffs, and refresh the review page.

Hold the saved stage while seeking approval for changed plan behavior, scope, checks, review, or Git endpoint. Use [Roadmap Review](../../../overdrive/references/roadmap-rules.md#roadmap-review) for changed roadmap outcomes, scope, or gate rules, including Quality thresholds, measurement, and timing.

When a [guardrail hook](../../../overdrive/references/guardrail-hook.md) is enabled, bind the same roadmap, plan, and approval in its state. Classify tests and production paths from the approved scope. In [required mode](../../../overdrive-implement/references/implementation-evidence.md#required-guardrail-mode), activate the verified receipt before advancing into Implementation. Release it at handoff or task switch.

## Verify

Match the human decision to the exact plan and terms digests. Check prerequisite handoffs and required guardrail state before a later transition to Implementation.

## Stop

Stop at Approve or the earlier unmet prerequisite. Record the receipt when it is verified and report the next action and owner.
