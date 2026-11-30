# Overdrive subcommands

Put the command after the Overdrive skill mention, for example `$overdrive status PAY-42`. In a host that does not use `$` mentions, say `Use Overdrive status PAY-42`. Resolve a task argument by exact ID or an unambiguous name. Look first in `.overdrive/tasks/`, then in existing repo records.

| Command | Start here and stop here |
|---|---|
| `help` | List the commands with usage. Also use this for a bare skill mention without a task request. |
| `init` | Run [workspace initialization](../subskills/overdrive-workspace-setup/SKILL.md#initialize). Stop after verifying storage and reporting the next action. |
| `wizard [agent]` | Run the [harness inspection](../subskills/overdrive-wizard/SKILL.md#inspect-the-executing-environment). Report skill availability, hook registration and trust, policy state, and verification gaps. |
| `wizard setup <agent>` | Run [harness setup](../subskills/overdrive-wizard/SKILL.md#set-up-the-selected-harness) for the named executor within the requested scope. Stop after verification and reporting the next action. |
| `migrate` | [Upgrade the existing `.overdrive/` workspace](../subskills/overdrive-migrate/SKILL.md#upgrade-the-workspace) to the installed version. Report the review link, migration warnings, and next action. |
| `migrate <task>` | [Adopt one existing task](../subskills/overdrive-migrate/SKILL.md#adopt-existing-work). Stop after reporting its checkpoint, unresolved prerequisites, and next action. |
| `status [task]` | Read the current task record and actual repo state. Report the stage, approved versions, verification gaps, blockers, and next action with its owner. With no task argument, summarize the current roadmap and task queue. Report Git and Floorplan readiness, hook trust, active guardrail task, and covered paths using the [status check](workflow-evidence.md#roadmap-review-and-approve). |
| `groom <request>` | Start at [research and grooming](grooming.md). Resolve open decisions and present the roadmap with the required interactive review, inline Mermaid diagram, and gate rules. Stop at Roadmap Review or an unresolved prerequisite. |
| `plan <task>` | For a ready task, prepare or revise its versioned [plan](delivery.md#plan-and-approve-gate) and present it at the Approve gate. Stop before test or production changes. If the task needs a roadmap decision, return it to grooming. |
| `run <task>` | Carry one task through the approved [delivery flow](delivery.md). Reconcile any prior checkpoint using the `resume` steps. If approval is missing or stale, call `plan <task>` and stop at the Approve gate. Start implementation with [Floorplan](delivery.md#floorplan-in-implementation), then implement with TDD. Call `review <task>` before applying Quality. |
| `resume [task]` | Continue a saved checkpoint after reconciling it with the repo, approval, and candidate evidence. Recheck the [approved source and candidate](workflow-evidence.md#candidate-and-quality) before reusing evidence. Use the current task if it is identifiable, or select the only unfinished checkpoint. If several qualify, list them and ask which one. Use the matching procedure from the saved stage once its prerequisites are met. Route a missing or stale roadmap decision to `groom` before `plan` or implementation. |
| `review [task]` | Use [Overdrive Review](../subskills/overdrive-review/SKILL.md). With a task, audit the candidate against its approved plan and Quality rules. Without a task, walk through the accepted roadmap in dependency order and tie progression to evidence. Report the next action and its owner. |

`progression review` is an alias for `review` without a task. `help`, `status`, `review`, and `wizard [agent]` are read-only in the target project and harness. Inspect records, Git state, diffs, and already recorded evidence. Leave the task status, approval records, gate outcomes, files, and Git refs untouched. If `review` finds stale evidence, report the check that needs a fresh run and who owns it.

`run` and `resume` advance only the selected task within the existing authorization. Keep the approved plan, test-first guardrails, required checks, and Git endpoint in force. Stop at a blocker when its prerequisite is unavailable. After Git handoff, record completion and report the result and next action with its owner. Advance another task only if the user has also requested that scope.

A command selects a starting stage. Human approval and authorization are recorded separately. If the user supplies an unknown command as a command, show help.

## Dispatch the default workflow

A workflow call runs the named command's procedure in this session. Use the same procedures for explicit commands and for default workflow calls. A request to set up a workspace calls `init`. A request to update an existing `.overdrive/` workspace to the installed version calls `migrate`. A request to bring existing work into Overdrive resolves the task and calls `migrate <task>`. For a harness compatibility or guardrail check, call `wizard [agent]`. For a request to configure a specific harness, call `wizard setup <agent>`. For a walkthrough of overall progress against the accepted roadmap, call `review` without a task. Requests that only ask for setup, migration, adoption, status, review, grooming, or planning stop at the selected command's boundary.

For an ordinary delivery request, load the task state and start at the first applicable row. Reuse approvals that still apply. Advance to a later row only when its prerequisites are met and the user authorized that work.

| Current state | Call and transition |
|---|---|
| New intent, changed roadmap scope, or a gate rule needs review | Call `groom <request>` and obtain human acceptance of the roadmap and its gate rules. Select a task with settled dependencies and verifiable criteria. |
| Selected task has a saved checkpoint | Call `resume <task>`. Reconcile the checkpoint and continue its saved stage using the matching command procedure. If plan approval is stale, call `plan` and wait for approval. Preserve the checkpoint if a blocker remains. |
| Ready task needs a plan or renewed approval | Call `plan <task>`. Continue after the human approves the exact current plan version. |
| Ready task has current approval and no execution checkpoint | Call `run <task>`. |

During `run`, gather required evidence and call `review <task>` on the exact candidate. Use its read-only findings to apply the declared Quality rules inside `run`. Fix and retest in-scope issues, refresh stale evidence and review the new candidate, call `plan` for material plan changes, or call `groom` for changes to roadmap scope or gate rules. `run` owns the resulting gate record, authorized Git handoff, and completion report. A standalone `review` stops at its report and leaves the gate record unchanged.

After completion, report the result and next action with its owner before calling `plan`, `run`, or `resume` for another ready task. Continue only for tasks covered by the request.
