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
| `migrate <task>` | [Adopt or reconcile a task](../subskills/overdrive-migrate/SKILL.md#adopt-existing-work). Keep its saved stage and identify any earlier recovery step. |
| `status [task]` | [Inspect task or queue readiness](#inspect-or-resume-a-task). |
| `groom <request>` | [Route the request](grooming.md#check-the-request). Stop at the context summary, Roadmap view correction, Roadmap Review, or a prerequisite. |
| `grind [task or topic] [--save]` | [Refine every card on a paper-only roadmap](grind.md#refine-a-paper-only-roadmap), or research a standalone gap. Preview by default. `--save` records the findings and saves a paper-only refinement draft when applicable. |
| `wrap-up [task] [--save]` | [Capture reusable lessons](wrap-up.md) at a pause or handoff. Preview by default. Save to `.overdrive/learnings.md` with `--save`. |
| `plan <task>` | [Plan one task](delivery.md#plan-and-approve-gate). Stop at Approve or a roadmap decision. |
| `run <task>` | Start at the [implementation map](delivery.md#implementation-map) or continue from the checkpoint. |
| `resume [task]` | [Continue from a verified checkpoint](#inspect-or-resume-a-task) within existing authorization. |
| `review [task]` | [Audit a candidate or review roadmap progress](../subskills/overdrive-review/SKILL.md). |
| `multi-agent <request>` | [Coordinate delegated work](multi-agent.md) for an explicit Overdrive command or a new request. Follow the selected command's authorization and stopping point. |

`progression review` aliases `review` without a task. `wizard [agent]` aliases `wizard doctor [agent]`. `wizard setup <agent>` aliases `wizard setup --agent <name>`. `help`, `status`, `review`, `grind` and `wrap-up` without `--save`, and Wizard doctor and walkthrough are read-only. Command selection and human approval are recorded separately.

Before routing explicit or default delivery, check the saved roadmap and plan for paper-only intent. Route a [paper-only roadmap](grooming.md#paper-only-roadmaps) through Grind and exact delivery review before Plan. Route a [paper-only plan](delivery.md#paper-only-plans) to Plan Review or Approve. Keep execution paused until the applicable promotion is recorded.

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

**Run or resume.** Reconcile sync issues from verified evidence. Load the task's [Context sources](task-state.md#context-sources) and its governing roadmap. Verify the Git base and candidate. Start at the saved stage and follow `task.recovery` for an earlier procedure. Ask the designated owner for an outstanding decision and save the resolution before proceeding. Use the [checkpoint writer](task-state.md#record-a-checkpoint) at every transition. Use historical reads for prior receipts while the current task is held.

| Stage | Read first | Save or report before advancing |
|---|---|---|
| Groom | Context sources, open decisions, coarse roadmap draft | Freeze the working paper-only snapshot for Grind. Ask focused questions when a decision is needed. [Roadmap Review](grooming.md#roadmap-review) |
| Grind | Frozen paper-only roadmap, coarse cards, prior refinement, readiness decisions | Refine every card. Hold Grind and reopen Groom for decisions that affect readiness. Ask for roadmap review once the exact delivery revision is ready for Plan. [Grind](grind.md#refine-a-paper-only-roadmap) |
| Plan | Accepted roadmap, prior approval if any, starting inventory | Bind linked Design traces and any required Design decision. Save the exact approved plan and activate any required guardrail before entering Implementation. While waiting, pause the saved stage with the human decision owner. [Approve](delivery.md#plan-and-approve-gate) |
| Implementation | Approval, Blueprint, RED, required hook on the executing worktree | Save passing local checks and verify implementation exit. Prepare the exact candidate's required Architecture review before entering Review. Record the failed check and its owner when blocked. [Implementation](delivery.md#implementation-map) |
| Review | Exact candidate, implementation exit, candidate map, findings, declared reviewer inputs | Record findings and applicable decisions. Hold Review for blocking defects or a request for changes. Reverify the resulting candidate before entering Quality. [Findings](delivery.md#investigation-and-findings) |
| Quality | Current candidate and its declared Quality rules | Verify final Quality for a worktree endpoint or pre-commit Quality for the authorized Git endpoint. Save the verified Handoff candidate. [Quality](delivery.md#quality-gate-and-git-handoff) |
| Handoff | Approved endpoint, exact staged candidate or recorded commit, pending hosted checks | For a hosted candidate awaiting CI, keep the commit and check link in the task and identify the next owner. Verify final Quality and the endpoint before saving `done`. [Git handoff](delivery.md#quality-gate-and-git-handoff) |
| Done | Exact handoff receipt | Report the verified endpoint and any next action. If verification fails, report reconciliation and its owner. [Handoff verification](workflow-evidence.md#verify-a-recorded-handoff) |

## Dispatch the default workflow

Use the command table for setup, adoption, migration, and progression. For a context-only request, use [Gather project context](../subskills/overdrive-workspace-setup/SKILL.md#gather-project-context) and stop with the summary. For delivery, select the first applicable row.

For a request to correct the Roadmap view, use [Correct the Roadmap view](../subskills/overdrive-review/references/roadmap.md#correct-the-roadmap-view) before routing to delivery.

| Current state | Command |
|---|---|
| A saved checkpoint for the selected task | `resume <task>` |
| New intent, changed roadmap scope, or unsettled gate rules without a selected checkpoint | `groom <request>` |
| A frozen paper-only roadmap awaiting refinement or promotion | `grind --save` for refinement, or Roadmap Review when the exact delivery revision is ready for Plan |
| An accepted roadmap with missing or stale plan approval | `plan <task>` |
| Current approval and no delivery checkpoint | `run <task>` |

Advance on current prerequisites and authorization. Apply `review <task>` findings to Quality for the same candidate.
