# Refine and promote a paper-only roadmap

This recipe preserves legacy task roadmaps. For a new milestone roadmap, use [milestone delivery](../../../overdrive/references/milestone-workflow.md): the hour bound applies to children inside the milestone plan, and a valid bounded split retains its approval.

**Use when** a frozen coarse paper-only roadmap needs refinement or an exact delivery revision.

**Inputs.** Read the frozen snapshot and its proof, requirements, current checkpoint, and decisions.

## Procedure

### Refine a paper-only roadmap

In the delivery workflow, run Grind between Groom and Plan. Use the frozen coarse paper-only roadmap and cover **every card**. Bind the working snapshot's whole-file proof in `roadmapDraft` on the checkpoint. Use a saved Grind checkpoint for an existing task or create one for a refined card once it has a stable ID and a place in the working snapshot. A standalone `$overdrive grind` previews this work. `--save` saves the draft and its evidence. `$overdrive resume` follows the saved stage and its existing authorization.

1. Research each coarse card against the workdir and accepted requirements. Refine it into one or more independently verifiable delivery cards. Reuse an ID for the same outcome and use the [ID helper](../../../overdrive/references/task-state.md#naming) for new outcomes. Specify card scope in the summary, owner, exact acceptance criteria, dependencies, and `estimateMinutes` using the [one-hour split rule](../task-breakdown.md#split-tasks-that-exceed-one-hour). Carry the affected gate rules and update the Mermaid order and dependencies. A coarse card that already meets these conditions can map to itself.
2. Use the [ID helper](../../../overdrive/references/task-state.md#naming) for the first refined version and keep that ID for its feedback rounds. Freeze the paper-only draft and keep its cards `proposed`. In the [canonical roadmap](../../../overdrive-review/references/roadmap.md#viewer-input), set `refinement.from` to the frozen prior paper-only snapshot's whole-file proof. Set `refinement.cards` to `[{"from":"<coarse-card-id>","tasks":["<exact-card-id>"]}]` with every coarse and exact card present in the mapping. If a split replaces a checkpointed card, preserve its record and use the owner-approved supersession route. Carry the original requirement links into the successor cards.
3. Analyze open decisions using [priority-based triage](../../../overdrive/references/open-decisions.md). Keep affected card links even for medium/low decisions, which do not pause the flow. For critical/high decisions required now without an authorized alternative, hold only dependent cards and checkpoints, including downstream dependencies. Give the owner the evidence and recommendation through [Overdrive Groom](../../../overdrive-groom/SKILL.md), preserve the affected checkpoint's `grind` stage with Groom recovery, and continue independent refinement and eligible work.

Use [software development research](research-gap.md) for a specific gap that affects a card's scope, feasibility, or acceptance criteria.

### Promote the refined roadmap

When independent cards are ready under the [triage boundary](../../../overdrive/references/open-decisions.md), bind the exact refined paper-only snapshot in `roadmapDraft` at `grind`. For delivery, use the [ID helper](../../../overdrive/references/task-state.md#naming) for a separate revision and set `promotes` to that frozen snapshot's whole-file proof. Carry forward its cards in order, scope, gate rules, decisions, and Git endpoint. Move independent, fully specified cards from `proposed` to `ready`; move cards held by triaged blocking decisions or their downstream dependencies to `blocked`. Preserve decision triage and remove the paper-only flag. Legacy untriaged decisions retain their existing all-settled promotion rule. Ask the owner to review and accept this exact delivery revision. Replace `roadmapDraft` with the verified `roadmap` acceptance at `grind`, clear any hold through its recorded resolution, and use the checkpoint writer to enter `plan`. For a review-only request, present the completed paper-only revision and stop at review. The live queue and Approve verify prerequisite handoffs.

## Verify

Verify every coarse card maps to exact cards, all new decisions carry triage, and independent ready cards have complete criteria and dependencies. Check that blocked cards and dependents stay unavailable for execution while medium/low decisions create no hold. Verify the accepted proof before entering Plan.

## Stop

Return findings for a preview, stop at the requested review boundary, or hand a verified delivery revision to Plan within the active authorization.

For a Hamon handoff, carry its exact `requirements` binding through every refinement and promotion. Check criterion and direction coverage after splitting cards. Keep requirement-intent questions with Hamon through Spin; keep technical refinement in Overdrive. A changed accepted requirement starts the applicable roadmap amendment, rather than changing the bound proof in place.
