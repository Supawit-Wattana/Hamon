# Overdrive subcommands

Use `$overdrive <command>` or `Use Overdrive <command>`. Resolve task IDs or unambiguous names in `.overdrive/tasks/`.

| Command | Procedure and stopping point |
|---|---|
| `help` | List commands for help, a bare mention, or an unknown command. |
| `init` | [Prepare workspace storage](../subskills/overdrive-workspace-setup/SKILL.md#initialize), report readiness, then read existing project documents for context. |
| `wizard doctor [agent] [--task <id>]` | [Diagnose the loaded skill, harness, worktree, and checkpoint](../subskills/overdrive-wizard/references/doctor-walkthrough.md#doctor). |
| `wizard walkthrough [stage] [--task <id>]` | [Coach the user through the skill](../subskills/overdrive-wizard/references/doctor-walkthrough.md#walkthrough) with copyable prompts, expected evidence, and the next decision. |
| `wizard setup --agent <name>` | [Set up and verify](../subskills/overdrive-wizard/SKILL.md#set-up-the-selected-harness) the selected harness, including append-only `AGENTS.md` for project setup. Offer separate choices for the playbook and worker models, then stop. |
| `migrate` | [Upgrade workspace and review](../subskills/overdrive-migrate/SKILL.md#upgrade-the-workspace). |
| `migrate <task>` | [Adopt a task](../subskills/overdrive-migrate/SKILL.md#adopt-existing-work) through its earliest unresolved checkpoint. |
| `status [task]` | [Inspect task or queue readiness](#inspect-or-resume-a-task). |
| `groom <request>` | [Route the request](grooming.md#check-the-request). Stop at the context summary, Roadmap view correction, Roadmap Review, or a prerequisite. |
| `grind [task or topic] [--save]` | [Research gaps](grind.md) before using Grillme. Stop with findings and next actions. `--save` records the handoff for a later session. |
| `plan <task>` | [Plan one task](delivery.md#plan-and-approve-gate). Stop at Approve or a roadmap decision. |
| `run <task>` | Start at the [implementation map](delivery.md#implementation-map) or continue from the checkpoint. |
| `resume [task]` | [Continue from a verified checkpoint](#inspect-or-resume-a-task) within existing authorization. |
| `review [task]` | [Audit a candidate or review roadmap progress](../subskills/overdrive-review/SKILL.md). |
| `multi-agent <request>` | [Coordinate delegated work](multi-agent.md) for an explicit Overdrive command or a new request. Follow the selected command's authorization and stopping point. |

`progression review` aliases `review` without a task. `wizard [agent]` aliases `wizard doctor [agent]`. `wizard setup <agent>` aliases `wizard setup --agent <name>`. `help`, `status`, `review`, `grind` without `--save`, and Wizard doctor and walkthrough are read-only. Command selection and human approval are recorded separately.

Before routing explicit or default delivery, check the request and the saved roadmap and plan for paper-only intent. Route a [paper-only roadmap](grooming.md#paper-only-roadmaps) to Roadmap Review first. Route a [paper-only plan](delivery.md#paper-only-plans) to Plan Review or Approve. Keep delivery paused until the applicable promotion is recorded.

## Inspect or resume a task

Run from the workdir. Omit the ID to use the active guardrail task, sole unfinished task, or queue.

```sh
workflow="<installed-overdrive>/scripts/workflow.mjs"
node "$workflow" checkpoint TASK_ID
```

Use the summary first. If the checkpoint is missing or legacy, read the task record and its governing roadmap section. Ask which task to resume when several qualify. Report pending recurrence alerts from the summary. [Acknowledge them during writable delivery](investigation.md#recurring-issues-and-rework).

For a small context window or an explicit request for compact context, use [the compact checkpoint](small-context.md#start-with-the-checkpoint). Expand any reported omissions before making a decision that needs the missing evidence.

**Status.** Report stage, verified milestones, blocker, next action, and owner. Surface `needsReconciliation` for invalid checkpoints or unverified completion. Report `unfinished` and `ready` separately. `awaitingRoadmapDecision` lists proposed tasks that need a delivery decision. `carryForward` lists earlier verified prerequisites awaiting reuse. `unmetPrerequisites` lists missing handoffs. Use counts for truncated lists. For environment readiness, run `node "$workflow" status TRUST` with observed `trusted`, `untrusted`, `unavailable`, or `unknown` trust.

For the selected task, report `syncIssues` with the affected paths and owners, and `reviewSync` if the saved page needs refresh. A verified handoff ahead of the checkpoint is a reconciliation action. Confirm the exact receipt in a writable session before recording completion. If a linked proof is missing or stale, recover or rerun that evidence at the applicable stage. A viewer-only issue calls for refresh and reload. [Checkpoint consistency](workspace-review.md#checkpoint-consistency)

**Run or resume.** Reconcile sync issues from verified evidence. Load the task's [Context sources](task-state.md#context-sources) and its governing roadmap. Verify the Git base and candidate. Follow the next applicable row and advance only on verified gate results.

| Stage | Read first | Save or report before advancing |
|---|---|---|
| Groom | Context sources, open decisions, current roadmap draft | Present the frozen roadmap and gate rules. Save explicit acceptance and bind adopting tasks after the human decides. [Roadmap Review](grooming.md#roadmap-review) |
| Plan | Accepted roadmap, prior approval if any, starting inventory | Bind linked Design traces and any required Design decision. Present the exact plan and terms, then save approval and bind the checkpoint to those accepted terms. While waiting, leave `plan/paused` with the human decision owner. [Approve](delivery.md#plan-and-approve-gate) |
| Implementation | Approval, Blueprint, RED, required hook on the executing worktree | Save the first missing milestone. Restore bound RED after reactivation and recheck its witnesses. Save passing local checks and verify implementation exit before review. Record the failed check and its owner when blocked. [Implementation](delivery.md#implementation-map) |
| Review or Quality | Exact candidate, implementation exit, candidate map, findings, declared reviewer inputs | Refresh stale candidate evidence. Save the findings and applicable decisions. Return defects to implementation and changed terms to the owning review. [Quality](delivery.md#quality-gate-and-git-handoff) |
| Handoff | Approved endpoint, exact staged candidate or recorded commit, pending hosted checks | For a hosted candidate awaiting CI, keep the commit and check link in the task and identify the next owner. Verify final Quality and the endpoint before saving `done`. [Git handoff](delivery.md#quality-gate-and-git-handoff) |
| Done | Exact handoff receipt | Report the verified endpoint and any next action. If verification fails, report reconciliation and its owner. [Handoff verification](workflow-evidence.md#verify-a-recorded-handoff) |

## Dispatch the default workflow

Use the command table for setup, adoption, migration, and progression. For a context-only request, use [Gather project context](../subskills/overdrive-workspace-setup/SKILL.md#gather-project-context) and stop with the summary. For delivery, select the first applicable row.

For a request to correct the Roadmap view, use [Correct the Roadmap view](../subskills/overdrive-review/references/roadmap.md#correct-the-roadmap-view) before routing to delivery.

| Current state | Command |
|---|---|
| New intent, changed roadmap scope, or unsettled gate rules | `groom <request>` |
| A saved checkpoint for the selected task | `resume <task>` |
| An accepted roadmap with missing or stale plan approval | `plan <task>` |
| Current approval and no delivery checkpoint | `run <task>` |

Advance on current prerequisites and authorization. Apply `review <task>` findings to Quality for the same candidate.
