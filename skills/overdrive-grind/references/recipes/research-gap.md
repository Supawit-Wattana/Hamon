# Research a requirement or decision gap

**Use when** Grind is scoped to a specific requirement, scope, or decision gap.

**Inputs.** Read the named task or topic and its governing evidence.

## Procedure

Use `$overdrive grind [task or topic] [--save]` for a scoped requirement, scope, or decision gap.

1. Trace each gap to the exact requirements, scope, criteria, and prior decisions. Identify what the gap blocks and which facts or decisions come first.
2. Research the affected code, tests, configuration, and history using [Read-only investigation](../../../overdrive/references/investigation.md#read-only-investigation). Consult authoritative external references when they can settle the gap. Compare viable solutions against the constraints. Cite evidence for current behavior and feasibility. Use governing requirements or the decision owner to establish intended behavior.
3. Use [Grillme](../../../overdrive-groom/references/grooming.md#grillme) for the smallest remaining question or owner choice. Present evidence, a recommendation, and its tradeoff. Ask prerequisite questions first and continue independent research while waiting.
4. Report conclusions, proposed wording or decisions, unresolved blockers, and the next action with its owner. Route roadmap changes to Roadmap Review and plan-only changes to Approve.

## Verify

Check the proposed answer against the cited sources and the requirements it affects. Identify any decision that still belongs to the owner.

## Stop

Report findings or use the authorized [save procedure](../grind-handoff.md#save-the-handoff). Keep gate decisions with their owning review.
