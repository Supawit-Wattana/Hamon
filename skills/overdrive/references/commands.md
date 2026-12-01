# Overdrive subcommands

Use `$overdrive <command>` or `Use Overdrive <command>`. Resolve task IDs or unambiguous names in `.overdrive/tasks/`.

| Command | Procedure and stopping point |
|---|---|
| `help` | List commands for help, a bare mention, or an unknown command. |
| `init` | [Prepare workspace storage](../subskills/overdrive-workspace-setup/SKILL.md#initialize), report readiness, then read existing project documents for context. |
| `wizard [agent]` | [Inspect harness and guardrails](../subskills/overdrive-wizard/SKILL.md#inspect-the-executing-environment). |
| `wizard setup <agent>` | [Set up and verify](../subskills/overdrive-wizard/SKILL.md#set-up-the-selected-harness) the selected harness, then stop. |
| `migrate` | [Upgrade workspace and review](../subskills/overdrive-migrate/SKILL.md#upgrade-the-workspace). |
| `migrate <task>` | [Adopt a task](../subskills/overdrive-migrate/SKILL.md#adopt-existing-work) through its earliest unresolved checkpoint. |
| `status [task]` | [Inspect task or queue readiness](#inspect-or-resume-a-task). |
| `groom <request>` | [Check the requested outcome](grooming.md#check-the-request). Summarize context-only work. For delivery work, groom through Roadmap Review or an unresolved prerequisite. |
| `plan <task>` | [Plan one task](delivery.md#plan-and-approve-gate), then stop at the Approve gate or return to grooming for a roadmap decision. |
| `run <task>` | Start delivery at the [implementation map](delivery.md#implementation-map) or [resume](#inspect-or-resume-a-task). |
| `resume [task]` | [Continue from a verified checkpoint](#inspect-or-resume-a-task) within existing authorization. |
| `review [task]` | [Audit a candidate or review roadmap progress](../subskills/overdrive-review/SKILL.md). |

`progression review` aliases `review` without a task. `help`, `status`, `review`, and `wizard [agent]` are read-only in the project and harness. Command selection and human approval are recorded separately.

## Inspect or resume a task

Run from the project using the loaded package. Omit the ID for the active guardrail task, sole unfinished task, or an unfinished list.

```sh
workflow="<installed-overdrive>/scripts/workflow.mjs"
node "$workflow" checkpoint TASK_ID
```

Use the checkpoint's stage, next action, owner, blocker, and verification. Read one governing roadmap section and the task record if the checkpoint is missing or legacy. Ask which task to resume if several qualify. Surface [pending recurrence alerts](investigation.md#recurring-issues-and-rework) from the summary. Acknowledge reported alerts during writable delivery. Use the totals to identify shortened lists.

- **Status** reports readiness and evidence gaps. Without an ID, include ready tasks without checkpoints. For Git, map builder, hook state, and covered paths, run `node "$workflow" status TRUST` with observed `trusted`, `untrusted`, `unavailable`, or `unknown` trust. In the Hamon checkout, check the local package with `python3 -B install.py --local --check --project .`.
- **Resume or run** compares the approved base with the live Git base, checks the candidate, and follows the applicable stage below. Use `groom` for stale or missing roadmap acceptance and `plan` for stale or missing plan approval. Preserve blocked checkpoints. Report the next action before starting another authorized task.

| Stage | Read |
|---|---|
| Implementation | [Map and test-first delivery](delivery.md#implementation-map), then [exit](delivery.md#implementation-exit). |
| Review or Quality | [Implementation exit](delivery.md#implementation-exit) for live work, then [candidate review](delivery.md#prepare-the-architecture-review) or [Quality](delivery.md#quality-gate-and-git-handoff). |
| Handoff or done | [Verify the saved handoff](workflow-evidence.md#verify-a-recorded-handoff) using its exact candidate and recorded commit where applicable. |

## Dispatch the default workflow

Use the command table for setup, adoption, migration, and progression. For a context-only request, use [Gather project context](../subskills/overdrive-workspace-setup/SKILL.md#gather-project-context) and stop with the summary. For delivery, select the first applicable row.

| Current state | Command |
|---|---|
| New intent, changed scope, or unsettled gate rules | `groom <request>` |
| A saved checkpoint for the selected task | `resume <task>` |
| An accepted roadmap with missing or stale plan approval | `plan <task>` |
| Current approval and no delivery checkpoint | `run <task>` |

Advance on current prerequisites and authorization. Apply `review <task>` findings to Quality for the same candidate.
