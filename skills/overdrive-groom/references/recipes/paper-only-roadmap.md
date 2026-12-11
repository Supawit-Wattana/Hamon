# Paper-only roadmaps

This recipe preserves legacy task roadmaps. For a new milestone roadmap, use [milestone delivery](../../../overdrive/references/milestone-workflow.md): the hour bound applies to children inside the milestone plan, and a valid bounded split retains its approval.

**Use when** Groom is turning a new request into coarse cards for Grind.

**Inputs.** Read Hamon's feature listing derived from the idea, requirements, and context, plus accepted requirements and direction, the gathered workdir context, confirmed roles, scope, and open decisions.

## Procedure

Make the first software milestone a [local candidate for user manual testing](../../../overdrive/references/delivery.md#first-delivery-local-manual-testing). Keep remote deployment and additional release infrastructure outside that milestone.

Start new work with a coarse paper-only roadmap. Set `paperOnly: true` in the canonical roadmap and keep its cards `proposed`. Capture each outcome, rough boundary, known dependency, and open decision. Trace the included features through their requirement and criterion IDs into these cards. Keep deferred and excluded features visible in scope without adding their implementation to the first milestone. Put the cards and proposed gates in the Mermaid diagram, freeze the working snapshot, and pass it to [Overdrive Grind](../../../overdrive-grind/SKILL.md). If open questions prevent defining any cards, ask only those questions and stay in Groom until there are cards to refine.

For explicitly requested paper-only work, present the exact refined roadmap when the review-only deliverable is complete. For delivery, use the [promotion procedure](../../../overdrive-grind/references/recipes/refine-roadmap.md#promote-the-refined-roadmap) before requesting review. Existing accepted delivery roadmaps can continue at Plan under their established approvals.

### Draft the roadmap

Use the [ID helper](../../../overdrive/references/task-state.md#naming) to assign the new roadmap version and a stable task ID to each coarse card that needs one. Group the work by meaningful outcomes so Grind can trace each decomposition back to a card. Put the latest entry first in the [shared roadmap history](../../../overdrive/references/task-state.md#roadmap-order).

Record outcome, rough scope, priority, known dependencies, draft criteria, and proposed gates in the [roadmap JSON](../../../overdrive-review/references/roadmap.md#viewer-input). Use one roadmap stream for related work. Save a Mermaid flowchart in `mermaid` for task order, dependencies, both gates, declared failure routes, and the Git endpoint. Include it inline when presenting the roadmap and update it when Grind refines the cards. Cite source facts where they support a decision.

## Verify

Check that the frozen snapshot contains every coarse card and its proposed gates. If the work has a checkpoint, bind the draft under `roadmapDraft` before advancing.

## Stop

Hand the coarse snapshot to Grind. If a prerequisite prevents drafting, report the question and decision owner.
