---
name: overdrive-plan
description: Use when Overdrive plans an accepted roadmap milestone or legacy task, prepares its design and test design, or seeks approval of changed plan terms.
---

# Overdrive Plan

Apply the [shared guardrail contract](../spin/references/guardrails.md) across stages and skill switches. Read it once per working context and reuse it when already loaded.

Overdrive Plan owns test design: cases, scenarios, layers, fixtures, verifiers, expected assertions and pass targets in the governing milestone plan. An assigned Planner prepares it; a test-focused Reviewer assesses adequacy, Implementer writes coverage and observes applicable RED, and Verifier records actual outcomes. Use [shared specialists](../spin/references/specialists.md) when delegation is authorized.

For a new milestone roadmap, use [milestone planning and task refinement](../overdrive/references/milestone-workflow.md). Prepare one governing plan per milestone and decompose its obligations into bounded execution tasks; valid task refinements keep that approval. The task-plan recipes below remain the legacy route.

Start with the accepted roadmap, its rules and prerequisites, and any prior plan and checkpoint. Capture the starting inventory, proposed scope, [test design and counts](references/test-design.md), checks, and proposed Git endpoint.

When the work changes resumable or multi-stage behavior, select [relevant transition scenarios](../overdrive/references/verification-flow.md#plan-relevant-transitions) inside this plan's verification scope.

- Use [Plan for delivery](references/recipes/delivery-plan.md) for a delivery plan or to reapprove changed plan terms.
- Use [Prepare or promote a paper-only plan](references/recipes/paper-only-plan.md) for review-only work or when the owner authorizes promoting the existing draft.
- Use [Record an architecture decision](references/recipes/architecture-decisions.md) for a material choice that needs a durable rationale and verification.
- Use [Choose a software design pattern](references/recipes/design-patterns.md) when a code-structure choice affects callers, behavior variation, or a boundary.

When ready to present Design or Plan evidence, load [Overdrive Review](../overdrive-review/SKILL.md#prepare-review-evidence). Bind any required Design traces and decision. Route changed roadmap terms to Roadmap Review.

Stop `plan` at Approve or the earlier prerequisite. Record the exact receipt when approved. Verify readiness and any required guardrail before a later authorized action can enter Implementation. [Report the outcome](../overdrive/references/task-state.md#report-the-outcome).

For a worked example, see the [CSV test plan example](examples/csv-date-range.md).
