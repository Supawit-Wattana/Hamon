# Refine and promote a paper-only roadmap

**Use when** a frozen coarse paper-only roadmap needs refinement or an exact delivery revision.

**Inputs.** Read the frozen snapshot and its proof, requirements, current checkpoint, and decisions.

## Procedure

### Refine a paper-only roadmap

In the delivery workflow, run Grind between Groom and Plan. Use the frozen coarse paper-only roadmap and cover **every card**. Bind the working snapshot's whole-file proof in `roadmapDraft` on the checkpoint. Use a saved Grind checkpoint for an existing task or create one for a refined card once it has a stable ID and a place in the working snapshot. A standalone `$overdrive grind` previews this work. `--save` saves the draft and its evidence. `$overdrive resume` follows the saved stage and its existing authorization.

1. Research each coarse card against the workdir and accepted requirements. Refine it into one or more independently verifiable delivery cards. Reuse an ID for the same outcome and use the [ID helper](../../../overdrive/references/task-state.md#naming) for new outcomes. Specify card scope in the summary, owner, exact acceptance criteria, dependencies, and `estimateMinutes` using the [one-hour split rule](../task-breakdown.md#split-tasks-that-exceed-one-hour). Carry the affected gate rules and update the Mermaid order and dependencies. A coarse card that already meets these conditions can map to itself.
2. Use the [ID helper](../../../overdrive/references/task-state.md#naming) for the first refined version and keep that ID for its feedback rounds. Freeze the paper-only draft and keep its cards `proposed`. In the [canonical roadmap](../../../overdrive-review/references/roadmap.md#viewer-input), set `refinement.from` to the frozen prior paper-only snapshot's whole-file proof. Set `refinement.cards` to `[{"from":"<coarse-card-id>","tasks":["<exact-card-id>"]}]` with every coarse and exact card present in the mapping. If a split replaces a checkpointed card, preserve its record and use the owner-approved supersession route. Carry the original requirement links into the successor cards.
3. If an unresolved decision affects card readiness, link every affected card in `decisions[].tasks`. Give the owner the evidence and recommended answer for the decision and reopen [Overdrive Groom](../../../overdrive-groom/SKILL.md). Keep the saved stage at `grind` with `recovery.stage: "groom"`. Resolve the focused decision, then Grind the next paper-only round. Continue independent research where useful. Use an empty `tasks` list for informational decisions with no effect on readiness.

### Promote the refined roadmap

When all card-affecting decisions are resolved, bind the exact refined paper-only snapshot in `roadmapDraft` at `grind`. For delivery, use the [ID helper](../../../overdrive/references/task-state.md#naming) for a separate revision and set `promotes` to that frozen snapshot's whole-file proof. Carry forward its cards in order, scope, gate rules, decisions, and Git endpoint. Move the cards from `proposed` to `ready` and remove the paper-only flag. Ask the owner to review and accept this exact delivery revision. Replace `roadmapDraft` with the verified `roadmap` acceptance at `grind`, clear any hold through its recorded resolution, and use the checkpoint writer to enter `plan`. For a review-only request, present the completed paper-only revision and stop at review. The live queue and Approve verify prerequisite handoffs.

## Verify

Verify every coarse card maps to exact cards and all readiness decisions are resolved before asking for delivery acceptance. Verify the accepted proof before entering Plan.

## Stop

Return findings for a preview, stop at the requested review boundary, or hand a verified delivery revision to Plan within the active authorization.
