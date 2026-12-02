# Progression Review

Use `$overdrive review` for a read-only walkthrough from the accepted roadmap to the latest evidenced checkpoint for each task. Use the roadmap's own outcome, task order, dependencies, and gate rules.

## Establish the roadmap

1. Locate the active Git worktree, or use the selected project directory if Git is unavailable. Start with `.overdrive/roadmap.md`, a roadmap section in `.overdrive/tasks/` for single-task work, or the project's recorded roadmap location. Follow the roadmap's task links or resolve exact task IDs. For work across branches or worktrees, use the checkpoint recorded for each task.
2. Identify the accepted roadmap version, scope, gate rules, and human decision from [review evidence](../../../references/workflow-evidence.md#roadmap-review-and-approve). Use the task's verified binding when it establishes the roadmap. Otherwise, use accepted revision order within the applicable stream. If several streams fit, ask which to review. Call out pending revisions. If acceptance is unverified, report the observed checkpoints, missing proof, and known decision owner. [Governing roadmap selection](../../../references/workspace-review.md#review-tabs)
3. Link the accepted roadmap and the existing [workspace review](../../../references/workspace-review.md) if available. Open Overview and identify the accepted revision in Roadmap. Use the task records and evidence for current progress and report any lag in the saved view. Keep the review read-only.

## Reconcile each task

- Check the task's acceptance criteria, dependencies, saved stage, and most recent evidence. Use the agreed Approve and Quality rules. Inspect the recorded plan approval, relevant worktree or candidate, Quality evidence, and agreed Git endpoint as applicable. Use the existing [candidate and Quality checks](../../../references/workflow-evidence.md#candidate-and-quality) when their inputs match the candidate being inspected.
- Count a task as complete only when its approved plan, applicable Quality evidence, and agreed Git handoff are evidenced and still apply to the accepted scope. Use the read-only [handoff check](../../../references/workflow-evidence.md#verify-a-recorded-handoff) with the saved receipt. It verifies the recorded commit even after `HEAD` moves and checks hosted endpoint evidence for pushes, pull requests, and merges. For older records, reconcile the saved review evidence with the exact commit and endpoint observation. If the evidence is incomplete, name the missing proof.
- Show the first unmet condition for each unfinished task. A pending required push, PR, or merge keeps the task open after Quality. A task with an unmet prerequisite is blocked even if its card says ready. If a record is missing or evidence is stale or unavailable, name the gap and report the claimed stage as unverified. Flag missing or circular dependencies instead of guessing the order.

## Walk the human through progress

1. Lead with the roadmap version and outcome, the number of verified complete tasks out of the accepted scope when that scope is verified, and the most important reason work can or cannot advance. If an earlier checkpoint is available, mention material progress since then.
2. Walk through the tasks in roadmap dependency order. For each task, show the ID and outcome, current stage or completed endpoint, and the evidence link or unmet condition. When a saved Blueprint or candidate has Design mappings, link its [Architecture trace](../../../references/workspace-review.md#trace-code-to-requirements) to show the relevant requirements and approved paths. Show dependencies where they affect what can start. Group by milestones only when the roadmap defines them.
3. Close with the next concrete action, its owner if recorded, and what it unblocks. Use the existing [command routes](../../../references/commands.md#dispatch-the-default-workflow). For example, a task awaiting the agreed PR merge stays at Git handoff, and its dependents stay blocked. Name the person responsible for the merge and their next step. If only a draft exists, identify Roadmap Review as the next step. If all accepted work is complete, say so.

Stop after the walkthrough. Leave task records, approval receipts, gate outcomes, and Git refs untouched. Reuse available evidence without rebuilding artifacts, running delivery, or requesting new approvals.
