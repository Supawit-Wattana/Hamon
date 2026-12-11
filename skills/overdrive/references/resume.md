# Task status and resume

Legacy task reference. For milestone records, use [milestone delivery](milestone-workflow.md). Choose the route by record type.

## Inspect or resume a task

Run from the workdir. Omit the ID to use the active guardrail task, sole unfinished task, or queue.

```sh
workflow="<installed-overdrive>/scripts/workflow.mjs"
node "$workflow" checkpoint TASK_ID
```

Use the summary first. If the checkpoint is missing or legacy, read the task record and its governing roadmap section. Ask which task to resume when several qualify. Report pending recurrence alerts from the summary. [Acknowledge them during writable delivery](investigation.md#recurring-issues-and-rework).

For a small context window or an explicit request for compact context, use [the compact checkpoint](small-context.md#start-with-the-checkpoint). Expand any reported omissions before making a decision that needs the missing evidence.

**Status.** Use [the outcome report](task-state.md#report-the-outcome) with the saved checkpoint and verified milestones. Surface `needsReconciliation` for invalid checkpoints or unverified completion. Report `unfinished` and `ready` separately. `awaitingRoadmapDecision` lists proposed tasks that need a delivery decision. `carryForward` lists earlier verified prerequisites awaiting reuse. `unmetPrerequisites` lists missing handoffs. Use counts for truncated lists. For environment readiness, run `node "$workflow" status TRUST` with observed `trusted`, `untrusted`, `unavailable`, or `unknown` trust.

For the selected task, report `syncIssues` with the affected paths and owners, and `reviewSync` if the saved page needs refresh. A verified handoff ahead of the checkpoint is a reconciliation action. Confirm the exact receipt in a writable session before recording completion. If a linked proof is missing or stale, recover or rerun that evidence at the applicable stage. A viewer-only issue calls for refresh and reload. [Checkpoint consistency](checkpoint-evidence.md#checkpoint-consistency)

**Run or resume.** Load the task's [Context sources](task-state.md#context-sources) and governing roadmap. If the request changes governing terms, apply [amendment routing](commands.md#route-amendments) before any continuation writes. Otherwise reconcile sync issues from verified evidence and verify the Git base and candidate as applicable. Select the saved stage's owner from the table. When `task.recovery` calls for an earlier stage, load that owner's procedure and keep the saved stage. Ask the designated owner for an outstanding decision and save the resolution before proceeding. Use the [checkpoint writer](task-state.md#record-a-checkpoint) at every transition. Use historical reads for prior receipts while the current task is held.

| Stage | Owner and evidence to read | Save or report before advancing |
|---|---|---|
| Groom | [Groom](../../overdrive-groom/SKILL.md) with context sources, open decisions, and any coarse roadmap draft | Freeze the working paper-only snapshot for Grind. Ask focused questions when a decision is needed. |
| Grind | [Grind](../../overdrive-grind/SKILL.md) with the frozen paper-only roadmap, coarse cards, prior refinement, and readiness decisions | Refine every card. Apply [decision triage](open-decisions.md): hold only affected cards for critical/high decisions required now without an authorized alternative, and continue independent work. Preserve historical untriaged hold semantics. Ask for roadmap review once the exact delivery revision is ready for Plan. |
| Plan | [Plan](../../overdrive-plan/SKILL.md) with the accepted roadmap, any prior approval, and starting inventory | Bind Design traces and any required Design decision. Save the exact approved plan and activate any required guardrail before entering Implementation. While waiting, pause with the human decision owner. |
| Implementation | [Implement](../../overdrive-implement/SKILL.md) with approval and any saved Blueprint and RED evidence. Verify any required hook on the executing worktree. | Save passing local checks and verify implementation exit. Prepare the exact candidate's required Architecture review before entering Review. Record the failed check and its owner when blocked. |
| Review | [Prepare review evidence](../../overdrive-review/SKILL.md#prepare-review-evidence) with the exact candidate, implementation exit, candidate map, findings, and reviewer inputs | Record findings and applicable decisions. Hold Review for blocking defects or a request for changes. Reverify the candidate before entering Quality. [Findings](delivery.md#investigation-and-findings) |
| Quality | [Verify Quality](delivery.md#verify-quality) with the current candidate and declared Quality rules | Verify final Quality for a worktree endpoint or pre-commit Quality for the authorized Git endpoint. Save the verified Handoff candidate. |
| Handoff | [Complete Git handoff](delivery.md#complete-git-handoff) from the saved candidate, exact commit if present, check links, and approved endpoint | Reconcile any verified result, finish outstanding checks and endpoint verification, then save `done`. |
| Done | [Handoff verification](handoff-evidence.md#verify-a-recorded-handoff) with the exact handoff receipt | Report the verified endpoint and any next action. If verification fails, report reconciliation and its owner. |

## Spin communication

On resume, inspect outstanding Spin exchanges for the task as well as recorded spinHolds. Answering one question does not clear another. Existing intent can be incorporated with its exact evidence; changed intent needs accepted replacement requirements and the adopting roadmap/plan before resumption. Cancellation closes transport but does not itself answer a blocking requirement question.
