# Overdrive subcommands

## Resolve the request

Use `$overdrive <command>` or `Use Overdrive <command>` for an explicit command. Match the longest command form first, so `review refresh` selects a page refresh even if a task is named “refresh”. Route context-only or view-only intent before looking at a delivery checkpoint. Treat “overdrive start with current workspace's context files” and a context-only `groom` request as the read-only [context pass](../../overdrive-workspace-setup/SKILL.md#gather-project-context). A mixed request that asks for a change after reading context uses the owning delivery route.

For other explicit commands, use the table below. For plain-language requests, use the [default workflow](#dispatch-the-default-workflow) before considering help. Resolve task IDs or unambiguous names in `.overdrive/tasks/`. An unknown explicit subcommand displays help.

| Command | Procedure and stopping point |
|---|---|
| `help` | List commands for help, a bare mention, or an unknown explicit subcommand. |
| `init` | [Prepare workspace storage](../../overdrive-workspace-setup/SKILL.md#initialize), report readiness, then read existing project documents for context. |
| `wizard doctor [agent] [--task <id>]` | [Wizard](../../overdrive-wizard/SKILL.md#inspect-the-executing-environment) diagnoses the loaded skill, harness, worktree, and checkpoint. |
| `wizard walkthrough [stage] [--task <id>]` | [Wizard](../../overdrive-wizard/SKILL.md#inspect-the-executing-environment) coaches the user with copyable prompts, expected evidence, and the next decision. |
| `wizard setup --agent <name>` | [Set up and verify](../../overdrive-wizard/SKILL.md#set-up-the-selected-harness) the selected harness, including append-only `AGENTS.md` for project setup. Offer separate choices for the playbook and worker models, then stop. |
| `migrate` | [Upgrade workspace and review](../../overdrive-migrate/SKILL.md#upgrade-the-workspace). |
| `migrate <task>` | [Adopt or reconcile a task](../../overdrive-migrate/SKILL.md#adopt-existing-work). Keep its saved stage and identify any earlier recovery step. |
| `status [task]` | [Inspect task or queue readiness](resume.md#inspect-or-resume-a-task). |
| `groom <request>` | [Groom](../../overdrive-groom/SKILL.md) researches requirements and prepares a coarse roadmap for Grind. Route context-only work and Roadmap view corrections to their own procedures. |
| `grind [task or topic] [--save]` | [Grind](../../overdrive-grind/SKILL.md) refines every paper-only card or researches a standalone gap. Preview by default. `--save` records the findings and saves a paper-only refinement draft when applicable. |
| `wrap-up [task] [--save]` | [Capture reusable lessons](wrap-up.md) at a pause or handoff. Preview by default. Save to `.overdrive/learnings.md` with `--save`. |
| `plan <task>` | [Plan](../../overdrive-plan/SKILL.md) prepares one task and stops at Approve or a roadmap decision. |
| `run <task>` | Use the checkpoint when available. When Implementation is next, load [Implement](../../overdrive-implement/SKILL.md) and begin with the Blueprint. |
| `resume [task]` | [Continue from a verified checkpoint](resume.md#inspect-or-resume-a-task) within existing authorization. |
| `review refresh` | [Refresh the page](../../overdrive-review/SKILL.md#refresh-the-page) from saved evidence, report warnings, and stop. |
| `review [task]` | [Inspect saved evidence](../../overdrive-review/SKILL.md#inspect-saved-evidence) for a candidate audit or roadmap progress. |
| `multi-agent <request>` | [Coordinate delegated work](multi-agent.md) for an explicit Overdrive command or a new request. Follow the selected command's authorization and stopping point. |

`progression review` aliases `review` without a task. `wizard [agent]` aliases `wizard doctor [agent]`. `wizard setup <agent>` aliases `wizard setup --agent <name>`. `help`, `status`, `review [task]`, Wizard doctor and walkthrough, and `grind` and `wrap-up` without `--save` are read-only. `review refresh` writes the generated page. Command selection and human approval are recorded separately.

## Load the owning subskill

Before routing explicit or default delivery, check the saved roadmap and plan for paper-only intent. Route a paper-only roadmap through [Grind](../../overdrive-grind/SKILL.md) and exact delivery review before Plan. Route a [paper-only plan](../../overdrive-plan/references/recipes/paper-only-plan.md#paper-only-plans) to Plan Review or Approve. Keep execution paused until the applicable promotion is recorded.

Before an authorized workspace write or delivery edit, [check the workspace layout](../../overdrive-workspace-setup/SKILL.md#check-the-workspace-version). Use the indicated migration or repair route when the layout blocks writes.

For the next eligible action, invoke the linked sibling skill if the harness exposes that copy from the same installation. Otherwise, read its linked `SKILL.md` by path. Read the relevant section when the tool supports section reads. Load additional references when a prerequisite, decision, or missing evidence calls for them. Switch skills when an authorized handoff or recovery changes the owning procedure. Keep the original command's authorization and stopping point, including read-only modes. A direct stage invocation applies the same prerequisites and gates. Skill loading uses the current agent. Delegate only through the [multi-agent workflow](multi-agent.md) when the user explicitly requests it.

## Inspect or resume a task

See [the checkpoint and resume procedure](resume.md#inspect-or-resume-a-task).

## Dispatch the default workflow

Use the command table for setup, adoption, migration, and progression. Apply [context-only routing](#resolve-the-request) before selecting a saved checkpoint.

| Review intent | Route |
|---|---|
| Audit a saved candidate or walk through roadmap progress | `review [task]`. |
| Refresh the review UI from saved evidence | `review refresh`. |
| Correct a specific Roadmap view | [Verify the reported mismatch](../../overdrive-review/SKILL.md#correct-the-roadmap-view) before selecting a correction. |

For delivery, apply [amendment routing](#route-amendments) before selecting a saved checkpoint for ordinary continuation. Then use the first applicable row.

| Current state | Command |
|---|---|
| Requested change to accepted roadmap terms or approved plan terms | [Route the amendment](#route-amendments) while preserving any saved stage. |
| A saved checkpoint for the selected task | `resume <task>` |
| New intent or unsettled requirements or gate rules without a governing roadmap | `groom <request>` |
| A frozen paper-only roadmap awaiting refinement or promotion | `grind --save` for refinement, or Roadmap Review when the exact delivery revision is ready for Plan |
| An accepted roadmap with missing or stale plan approval | `plan <task>` |
| Current approval and no delivery checkpoint | `run <task>` |

Advance on current prerequisites and authorization. The authorized [delivery procedure](delivery.md#investigation-and-findings) applies a read-only audit's findings to Quality for the same candidate.

## Route amendments

Compare the requested behavior with the governing roadmap and exact plan before continuing, including when the message uses `run` or `resume`. A request to discuss a possible correction remains read-only. For an authorized amendment, preserve the saved `stage` and its proofs. [Record a hold](task-state.md#record-a-checkpoint) on affected unfinished work while the decision is pending. Describe the old and proposed terms, affected cards and checks, the unblock condition, and the person who owns the decision. When a completed or closed task needs further work, preserve its checkpoint and propose a successor card under the amended terms.

| Change | Route |
|---|---|
| Accepted requirements, acceptance criteria, roadmap scope, or gate rules | Use [Groom recovery](../../overdrive-groom/SKILL.md#amend-an-accepted-roadmap) for the affected terms and request Roadmap Review when the corrected frozen revision is ready. Bind the accepted revision and verify any required new plan before resuming delivery. |
| Approved plan scope within the accepted roadmap, test design, verifier within the declared rules, or Git endpoint | Use [Plan and Approve](../../overdrive-plan/references/recipes/delivery-plan.md#plan-and-approve-gate) for the exact amended terms. Bind the new approval and verify readiness before resuming delivery. |
| Implementation fails an unchanged approved requirement | Use the declared failure route and test-first recovery at the saved stage. |

For example, changing an accepted CSV end date from inclusive to exclusive changes the roadmap criterion. Hold the saved stage for the amendment and update the plan tests after the exact corrected roadmap is accepted.
