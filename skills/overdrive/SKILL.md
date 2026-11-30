---
name: overdrive
description: Use when setting up or upgrading an Overdrive workspace, configuring a harness, adopting existing work, reviewing roadmap progress, or planning, delivering, or resuming a repository change under a human-reviewed roadmap with declared Approve and Quality gate rules.
---

# Hamon Overdrive

Run a repository change from human intent to a verified Git handoff. Keep one task record so a fresh session can recover what was approved, what has been verified, and what to do next.

## Route through subcommands

Read [Overdrive subcommands](references/commands.md) before starting work. For an explicit command such as `$overdrive status PAY-42`, apply that command’s scope and stopping point. For an ordinary request, use the [default dispatcher](references/commands.md#dispatch-the-default-workflow) to call the matching subcommands.

## Load task state

1. Read applicable repository instructions and locate the intent, roadmap, and task record, starting in `.overdrive/`. Reconcile the saved stage, current worktree, approved roadmap and plan, candidate, and evidence. Preserve existing work. Identify stale evidence during inspection and refresh it only during authorized delivery.
2. For a single task, keep one record with the intent, roadmap entry and gate rules, implementation plan, and handoff state. Link any existing shared roadmap or rule instead of copying it. Keep the accepted roadmap and plan versions identifiable as status and evidence are updated.

## Workdir storage

Use the active Git worktree root as the workdir. For work before Git exists, use the chosen project working directory. Store new Overdrive records and durable evidence under `.overdrive/` in that workdir. Use `.overdrive/tasks/<task-id>.md` for the task record, with a stable filename-safe ID. Keep the Mermaid diagram inline in the roadmap section. Use `.overdrive/roadmap.md` when multiple tasks need a new shared roadmap. Link existing records and resume checkpoints at their saved paths.

Use `.overdrive/scratch/` for temporary files and as the working directory for self-contained temporary commands. Run commands that operate on the repo from their appropriate repo directory. Use separate scratch subdirectories when concurrent tasks need them. Move or summarize evidence needed to resume or review a task into the durable record before relying on it. Use `.overdrive/guardrail.json` for active hook state. Keep scratch and hook state out of commits. Use [`init`](subskills/overdrive-workspace-setup/SKILL.md#initialize) to set up a workspace, [`migrate`](subskills/overdrive-migrate/SKILL.md#upgrade-the-workspace) to bring an existing `.overdrive/` workspace up to the installed version, or [`migrate <task>`](subskills/overdrive-migrate/SKILL.md#adopt-existing-work) to adopt a task. Other commands that write state create storage paths as needed. Read-only commands inspect existing paths.

Use the [Overdrive Review subskill](subskills/overdrive-review/SKILL.md) for roadmap, architecture, candidate, and progression reviews. Present one [workspace review UI](references/workspace-review.md) at `.overdrive/review/index.html`. Grooming and delivery refresh this page. Retain frozen snapshots under `.overdrive/evidence/` for gate verification, and keep the generated review directory out of Git.

Store companion outputs under `.overdrive/` when their destination is configurable. Link outputs from tools with fixed locations, including Floorplan’s native map, in the task record.

Call [Floorplan only during implementation](references/delivery.md#floorplan-in-implementation), after plan approval. Keep the verified artifact link in the existing task record.

Apply the approved roadmap rules as written. A missing or ambiguous rule, or a proposed rule change, belongs in Roadmap Review. The gates use the declared rules as guardrails. New requests and actionable Git or CI findings can enter grooming while other work continues.

Use the [workflow evidence](references/workflow-evidence.md) helper to bind reviewed roadmap and plan versions, the starting inventory, and Quality evidence to the current task. Keep the structured receipt with the existing task's evidence.

## Keep handoff state

Update the task record at a gate, stage change, pause, or handoff. Keep its [review checkpoint](references/workspace-review.md#task-checkpoints) current so the shared page can show the next action. Include:

- Task and intent, roadmap section or link, approved gate-rule version, task-plan version, and approval evidence.
- Current stage and status, worktree or branch, candidate revision or relevant working-tree diff, and any uncommitted work the receiver needs.
- Links to test runs, reviews, finding dispositions, decision records, or experiment results that affect the next action.
- Blocker and unblock condition when paused, next action and owner, and final Git reference when done.

When an active task encounters a material issue or unplanned rework, run the [recurrence check](references/investigation.md#recurring-issues-and-rework) at the next gate, stage change, pause, or handoff. Report a pending pattern in the current conversation and link the acknowledgment from the task record. Read-only commands may inspect recorded patterns as context and leave alert history untouched.

Resume at the saved stage once unblocked. Other ready tasks may proceed within the authorized scope. Record when the human closes or supersedes a task. Preserve lasting design decisions in the repo’s established docs and reviewed standing instructions in its agent guidance. Keep proposals labeled until approved. Store links or sanitized excerpts for evidence that contains sensitive data.

Overdrive owns the workflow and task record. Use the [companion loader](references/companions.md) for focused techniques when needed and keep their outputs in the existing record. Choose one experiment loop per task. Use only authorized local Git operations and external actions.

When a [harness guardrail hook](references/guardrail-hook.md) is enabled for this worktree, keep its state aligned with the approved roadmap, current plan, and failing-test evidence. Use the harness’s covered structured editing tools so the hook can check them. Apply the same guardrails during delivery and Quality review across all editing tools.
