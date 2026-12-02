# Grind requirements and decisions

Use `$overdrive grind [task or topic] [--save]`. Resolve the named target in the workdir or use the active task or sole applicable roadmap or plan. Ask which to use only if the target remains ambiguous after inspection.

1. Trace each gap to the exact requirements, scope, criteria, and prior decisions. Identify what the gap blocks and which facts or decisions come first.
2. Research the affected code, tests, configuration, and history using [Read-only investigation](investigation.md#read-only-investigation). Consult authoritative external references when they can settle the gap. Compare viable solutions against the constraints. Cite evidence for current behavior and feasibility. Use governing requirements or the decision owner to establish intended behavior.
3. Use [Grillme](grooming.md#grillme) for the smallest remaining question or owner choice. Present evidence, a recommendation, and its tradeoff. Ask prerequisite questions first and continue independent research while waiting.
4. Report conclusions, proposed wording or decisions, unresolved blockers, and the next action with its owner. Route roadmap changes to Roadmap Review and plan-only changes to Approve.

## Save the handoff

By default, report findings in chat. With `--save` or an explicit request to save, write a Markdown note under `.overdrive/evidence/grind/<task-or-topic-id>.md`. Reuse the task ID when present. For a topic without a task ID, use a stable [filename-safe ID](task-state.md#naming). Reuse the note for the same target and preserve earlier entries when they cover a different version or decision. Save only the target, governing version or paths, gaps, evidence links, proposed wording or decisions, and the remaining action and owner. Keep approval records and checkpoint state intact.

In a later writable `groom`, `plan`, or `resume`, read the linked note or look up the selected task ID in that folder. Verify its cited version and relevant sources, then link the note from [Context sources](task-state.md#context-sources) when it informs the task. Use any answers as review input and record approvals through the owning gate.
