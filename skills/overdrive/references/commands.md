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
| `groom <request>` | [Route the request](grooming.md#check-the-request). Stop at the context summary, Roadmap Review, or a prerequisite. |
| `plan <task>` | [Plan one task](delivery.md#plan-and-approve-gate). Stop at Approve or a roadmap decision. |
| `run <task>` | Start at the [implementation map](delivery.md#implementation-map) or continue from the checkpoint. |
| `resume [task]` | [Continue from a verified checkpoint](#inspect-or-resume-a-task) within existing authorization. |
| `review [task]` | [Audit a candidate or review roadmap progress](../subskills/overdrive-review/SKILL.md). |

`progression review` aliases `review` without a task. `help`, `status`, `review`, and `wizard [agent]` are read-only in the project and harness. Command selection and human approval are recorded separately.

## Inspect or resume a task

Run from the workdir. Omit the ID to use the active guardrail task, sole unfinished task, or queue.

```sh
workflow="<installed-overdrive>/scripts/workflow.mjs"
node "$workflow" checkpoint TASK_ID
```

Use the summary first. If the checkpoint is missing or legacy, read the task record and its governing roadmap section. Ask which task to resume when several qualify. Report pending recurrence alerts from the summary. [Acknowledge them during writable delivery](investigation.md#recurring-issues-and-rework).

**Status.** Report stage, evidence gaps, blocker, next action, and owner. For the queue, show `unfinished` and `ready` separately. The ready list requires a verified roadmap and verified prerequisite handoffs. Use the counts to label truncated lists. For environment questions, run `node "$workflow" status TRUST` using observed `trusted`, `untrusted`, `unavailable`, or `unknown` trust. To check Hamon's local installation, run `python3 -B install.py --local --check --project .`.

**Run or resume.** Preserve blockers. Resolve missing or stale roadmap acceptance with `groom` and missing or stale plan approval with `plan`. Before live delivery, check the Git base and candidate. Read only the checkpoint's stage below.

| Stage | Next action |
|---|---|
| Groom | Resolve missing or stale roadmap acceptance at [Roadmap Review](grooming.md#roadmap-review). |
| Plan | Resolve missing, stale, or superseded plan approval at [Approve](delivery.md#plan-and-approve-gate). Keep delivery paused while the human decision is pending. |
| Implementation | Follow the [map and test-first path](delivery.md#implementation-map) through [exit](delivery.md#implementation-exit). |
| Review or Quality | Recheck [implementation exit](delivery.md#implementation-exit) for live work. Refresh stale [candidate review](delivery.md#prepare-the-architecture-review) and findings before [Quality](delivery.md#quality-gate-and-git-handoff). |
| Handoff | If the exact commit exists, verify it and save or verify the receipt. Otherwise [complete the authorized endpoint](delivery.md#quality-gate-and-git-handoff). |
| Done | [Verify the recorded handoff](workflow-evidence.md#verify-a-recorded-handoff) against its exact candidate or commit. |

## Dispatch the default workflow

Use the command table for setup, adoption, migration, and progression. For a context-only request, use [Gather project context](../subskills/overdrive-workspace-setup/SKILL.md#gather-project-context) and stop with the summary. For delivery, select the first applicable row.

| Current state | Command |
|---|---|
| New intent, changed roadmap scope, or unsettled gate rules | `groom <request>` |
| A saved checkpoint for the selected task | `resume <task>` |
| An accepted roadmap with missing or stale plan approval | `plan <task>` |
| Current approval and no delivery checkpoint | `run <task>` |

Advance on current prerequisites and authorization. Apply `review <task>` findings to Quality for the same candidate.
