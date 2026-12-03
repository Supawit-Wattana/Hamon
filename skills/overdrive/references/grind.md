# Grind requirements and decisions

Use `$overdrive grind [task or topic] [--save]`. Resolve the named target in the workdir or use the active task or sole applicable roadmap or plan. Ask which to use only if the target remains ambiguous after inspection.

1. Trace each gap to the exact requirements, scope, criteria, and prior decisions. Identify what the gap blocks and which facts or decisions come first.
2. Research the affected code, tests, configuration, and history using [Read-only investigation](investigation.md#read-only-investigation). Consult authoritative external references when they can settle the gap. Compare viable solutions against the constraints. Cite evidence for current behavior and feasibility. Use governing requirements or the decision owner to establish intended behavior.
3. Use [Grillme](grooming.md#grillme) for the smallest remaining question or owner choice. Present evidence, a recommendation, and its tradeoff. Ask prerequisite questions first and continue independent research while waiting.
4. Report conclusions, proposed wording or decisions, unresolved blockers, and the next action with its owner. Route roadmap changes to Roadmap Review and plan-only changes to Approve.

## Refine a paper-only roadmap

In the delivery workflow, run Grind between Groom and Plan. Use the frozen coarse paper-only roadmap and cover **every card**. Bind the working snapshot's whole-file proof in `roadmapDraft` on the checkpoint. Use a saved Grind checkpoint for an existing task or create one for a refined card once it has a stable ID and a place in the working snapshot. A standalone `$overdrive grind` previews this work. `--save` saves the draft and its evidence. `$overdrive resume` follows the saved stage and its existing authorization.

1. Research each coarse card against the workdir and accepted requirements. Refine it into one or more independently verifiable delivery cards. Reuse an ID for the same outcome, and assign new IDs to new outcomes. Specify card scope in the summary, owner, exact acceptance criteria, dependencies, and `estimateMinutes` using the [one-hour split rule](grooming.md#split-tasks-that-exceed-one-hour). Carry the affected gate rules and update the Mermaid order and dependencies. A coarse card that already meets these conditions can map to itself.
2. Freeze the paper-only draft and keep its cards `proposed`. In the [canonical roadmap](../subskills/overdrive-review/references/roadmap.md#viewer-input), set `refinement.from` to the frozen prior paper-only snapshot's whole-file proof. Set `refinement.cards` to `[{"from":"<coarse-card-id>","tasks":["<exact-card-id>"]}]` with every coarse and exact card present in the mapping. If a split replaces a checkpointed card, preserve its record and use the owner-approved supersession route. Carry the original requirement links into the successor cards.
3. If an unresolved decision affects card readiness, link every affected card in `decisions[].tasks`. Give the owner the evidence and recommended answer for the decision and reopen [Overdrive Groom](../subskills/overdrive-groom/SKILL.md). Keep the saved stage at `grind` with `recovery.stage: "groom"`. Resolve the focused decision, then Grind the next paper-only round. Continue independent research where useful. Use an empty `tasks` list for informational decisions with no effect on readiness.

### Promote the refined roadmap

When all card-affecting decisions are resolved, bind the exact refined paper-only snapshot in `roadmapDraft` at `grind`. For delivery, prepare a separate revision with `promotes` set to that frozen snapshot's whole-file proof. Carry forward its cards in order, scope, gate rules, decisions, and Git endpoint. Move the cards from `proposed` to `ready` and remove the paper-only flag. Ask the owner to review and accept this exact delivery revision. Replace `roadmapDraft` with the verified `roadmap` acceptance at `grind`, clear any hold through its recorded resolution, and use the checkpoint writer to enter `plan`. For a review-only request, present the completed paper-only revision and stop at review. The live queue and Approve verify prerequisite handoffs.

## Save the handoff

By default, report findings in chat. For a standalone task or topic, `--save` or an explicit request to save writes a Markdown note under `.overdrive/evidence/grind/<task-or-topic-id>.md`. For a paper-only roadmap, also save the agreed draft and build its frozen Roadmap Review as described above. Reuse the task ID when present. For a topic without a task ID, use a stable [filename-safe ID](task-state.md#naming). Keep earlier notes for different versions or decisions. Save the governing version or paths, findings, evidence links, proposed decisions, and next action and owner. Record acceptance and checkpoint changes through their owning procedures.

In a later writable `groom`, `plan`, or `resume`, read the linked note or look up the selected task ID in that folder. Verify its cited version and relevant sources, then link the note from [Context sources](task-state.md#context-sources) when it informs the task. Use any answers as review input and record approvals through the owning gate.
