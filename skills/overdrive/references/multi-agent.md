# Multi-agent coordination

Use `$overdrive multi-agent <request>` or explicit user authorization to delegate an Overdrive task. Route a named command such as `run <task>` or `resume <task>` through the [command table](commands.md). Route a plain-language request through [default dispatch](commands.md#dispatch-the-default-workflow). The selected command sets the scope, write permissions, and stopping point.

Use [Wizard multi-agent inspection](../subskills/overdrive-wizard/references/multi-agent-setup.md#inspect-delegation) for the actual harness and profile. A matching binding records a saved opt-in for this worktree. Explicit user requests still support one-off delegation without a saved binding. Verify active tools and the worker's execution environment before relying on them.

## Coordinate the next stage

1. The coordinating agent resolves the active worktree and task, reads the [checkpoint summary](commands.md#inspect-or-resume-a-task) for existing work, and checks the exact governing roadmap, plan, and evidence required at the current stage. It owns task routing, checkpoint updates, gate records, the shared Review UI, and the authorized Git handoff. The workspace owner and designated reviewers supply required human decisions.
2. Use the fewest specialists needed and the selected harness's observed native delegation tool. The coordinating agent can work directly when delegation is unavailable. If a required independent reviewer is unavailable, follow the roadmap's missing-evidence route. If no route is recorded, keep the gate open and route the decision to the workspace owner.
3. Parallelize independent read-only work on stable evidence. Keep one writer per worktree and serialize work that changes a shared candidate or its evidence. Use separate worktrees only within the approved task scopes and guardrail policy. Verify required hook coverage in the executing worker's environment before assigning edits. [Harness verification](../subskills/overdrive-wizard/SKILL.md#inspect-the-executing-environment)

| Stage | Specialist work and output |
|---|---|
| Research and grooming | Explorers, analysts, or researchers return sources, requirements, and remaining gaps. The coordinator uses Grillme for decisions that still need an owner. |
| Roadmap, Design, and plan | A planner drafts scope, dependencies, design, test coverage, and gate evidence for the coordinator to present at the applicable review. |
| Implementation | A coder follows the approved Blueprint and RED–GREEN sequence and returns changed paths, test evidence, and the candidate. A debugger isolates failures. Documentation changes follow the same approved scope. |
| Review and Quality | A verifier returns observed check results. A reviewer or security reviewer returns findings for the exact candidate. A guardian can check evidence and boundaries. The coordinator applies the declared Quality rules and records human decisions. |
| Git handoff | A release specialist can prepare checks and endpoint evidence. The coordinator verifies Quality, executes the authorized Git operation, and saves the receipt. Useful follow-up context can be linked from the existing task record. |

## Pass context and verify results

Send the task ID, current stage, intended outcome, worktree, applicable scope and constraints, and the exact roadmap, plan, checkpoint, or candidate references needed for the assignment. Specify the allowed writes, expected output, and where to stop.

Resolve the selected worker's [configured model route](../subskills/overdrive-wizard/references/worker-models.md) before dispatch. Prefer local inference where available. If an explicitly selected model is unavailable or a fallback could send context outside the authorized boundary, pause that assignment until the owner approves a supported route. Use cloud inference only within existing authorization and send the minimum permitted context. Record the model the harness reports when available.

Ask the worker to return its assignment outcome, evidence paths, changed files, observed verifier results, applicable revision or candidate, and any blocker. Check those results against the current workspace state before using them. A worker's completion report ends its assignment. Advance the workflow on verified evidence and the applicable gate decision. Recheck evidence for the current candidate when a result refers to an earlier one.

Reuse a registered worker for a scoped follow-up when its context still applies. In oh-my-pi, use `agent://` when the session and tool support it. After interruption or expiry, use the [task record and checkpoint](task-state.md#record-a-checkpoint), saved approvals, and evidence to rebuild the assignment. For a required review, reach the designated reviewer through an available channel or use an alternate authorized by the roadmap. Save relevant outputs through the owning stage's existing evidence procedures. End at the selected command boundary with the next action and its owner.
