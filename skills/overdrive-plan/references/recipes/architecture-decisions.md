# Record an architecture decision

**Use when** a decision materially changes a shared contract, a system boundary, data ownership, a dependency with lasting impact, deployment or recovery, or an agreed system guarantee.

**Inputs.** Read the accepted roadmap, affected plan terms, any existing decision record, and relevant [Grind research](../../../overdrive-grind/references/recipes/research-gap.md).

## Procedure

1. Confirm who can decide. Carry the governing criterion, constraints, and evidence into the question. Within the delegated scope, handle reversible implementation choices in the Plan or Blueprint. Route changed requirements, roadmap scope, or gate rules through [Roadmap Review](../../../overdrive/references/roadmap-rules.md#roadmap-review).
2. Record the decision, rationale, accepted tradeoff, affected components, and verification. Compare viable alternatives when they could change the outcome. Give any material assumption a source or a check. Add a revisit condition when a measurable outcome or dependency could change the choice. Keep unanswered questions with their owners in the existing open decisions.
3. Follow the repository's ADR convention when it has one. Reference its source in the durable Design source and save the reviewable record in the same [Design snapshot](../../../overdrive-review/references/design-snapshots.md#architecture-decision-records). Generate a stable ID under the [naming rules](../../../overdrive/references/task-state.md#naming). A replacement gets a new decision ID and the exact prior Design proof.
4. Link each verification to a saved System Design component check. Where the decision protects a requirement, connect that check to the governing criterion, Quality rule, and existing planned test IDs through [Design traceability](../../../overdrive-review/references/design-snapshots.md#design-snapshots). Bind the exact Design proof into the plan. Use a separate Design decision only when the accepted roadmap requires one. Apply the existing [Plan Approve rules](delivery-plan.md#plan-and-approve-gate).

## Verify

Check that the evidence supports the chosen option and the reviewer can trace the constraint to a test, check, or documented verification method. Compare replacements against the prior frozen revision and preserve its receipt.

## Stop

Present the exact Design or Plan revision for the applicable review. Carry accepted constraints into the Blueprint, and route any change to approved behavior or terms through the owning review at the saved stage.
