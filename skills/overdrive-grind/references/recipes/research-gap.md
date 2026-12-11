# Software development research

**Use when** a specific requirement, scope, feasibility, or decision gap affects software work.

**Inputs.** Read the named task or topic and the exact roadmap card, plan, or open decision that governs it.

For POC research, use the [agreed question and evidence boundary](../../../overdrive/references/poc.md). Choose workspace investigation, web search, or deeper research according to the uncertainty, then connect findings to a bounded local experiment or decision.

## Procedure

For a standalone question, use `$overdrive grind [task or topic] [--save]`. When Groom or Plan calls this recipe, keep that stage's authorization and stopping point.

1. Link the governing revision, affected criteria or plan terms, and prerequisite decisions when they exist. State what the gap blocks and what would settle it.
2. Start with the worktree. Use [Read-only investigation](../../../overdrive/references/investigation.md#read-only-investigation) to trace the affected path and its effective configuration. Use the available research tools to check authoritative external sources when they can settle the question. Prefer upstream docs, release notes, or source matching the installed version. Cite the exact section or revision supporting each material claim and surface conflicts that could change the decision.
3. Compare feasible options against the agreed constraints when there is a real choice. State the observed behavior, the proposed behavior, and how to verify the proposal. Use the governing requirement or decision owner to establish intended behavior. If evidence leaves a choice with the owner, use [Grillme](../../../overdrive-groom/references/grooming.md#grillme) for the smallest remaining question. Present the recommendation and tradeoff, ask prerequisite questions first, and continue independent research where useful.
4. Return the finding, evidence, recommendation, verification, and any remaining blocker or decision with its owner and next action. Route changed requirements, roadmap scope, or gate rules to [Roadmap Review](../../../overdrive/references/roadmap-rules.md#roadmap-review). Route amendments to approved plan terms to [Approve](../../../overdrive-plan/references/recipes/delivery-plan.md#plan-and-approve-gate). Route an in-scope defect against unchanged requirements to [test-first recovery](../../../overdrive-implement/references/recipes/test-first.md#test-first-implementation) at the saved stage.

Choose evidence for the question.

| Question | Evidence and result |
| --- | --- |
| What happens today? | Trace the entry point, callers, data, effective configuration, and relevant tests or Git history. Report the behavior established by that evidence and where observation is still needed. |
| Will this work with our stack? | Check the resolved package or runtime version and matching upstream API or release notes. Record compatibility constraints and the smallest verification that would confirm the choice in this workspace. |
| What crosses a system boundary? | Trace the contract, its consumers, and relevant deployment or infrastructure evidence. Record the affected boundaries and any migration, rollout, or rollback implications that affect the decision. |
| Can the change meet a target? | Compare options against the same [quality scenario](../../../overdrive-groom/references/grooming.md#system-guarantees), using its baseline, workload or failure conditions, metric, and regression checks. State the uncertainty that could reverse the recommendation and the smallest verification that could settle it. Use [bounded experiments](../../../overdrive/references/experiments.md) when trials are authorized under an approved plan. |

Keep research read-only by default. When a local reproduction needs temporary files and is separately authorized, use `.hamon/scratch` within that scope. Record the command, relevant versions or inputs, and observed result. Label an unrun reproduction as proposed verification.

## Verify

Check whether the cited evidence supports the conclusion for the governing revision and environment. Separate inspected behavior, observed results, and inferences when they lead to different confidence in the decision.

## Stop

Stop when the question is settled or the remaining evidence or owner decision is explicit. Report findings or use the authorized [save procedure](../grind-handoff.md#save-the-handoff). Keep gate decisions with their owning review.

When the result supports a material architecture choice, carry the viable options, tradeoff, and verification into [Plan's decision record](../../../overdrive-plan/references/recipes/architecture-decisions.md) using the existing research handoff.

For a [design pattern choice](../../../overdrive-plan/references/recipes/design-patterns.md), trace the affected callers and existing conventions. Carry concrete examples of variation, duplication, or boundary translation, plus the behavior to preserve, into Plan.

Requirement intent belongs to Hamon. When research leaves an intent choice unresolved, use Spin to carry the exact question, evidence, affected work, and expected response. Technical investigation and unchanged-requirement defects remain in Overdrive.
