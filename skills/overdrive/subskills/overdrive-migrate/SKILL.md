---
name: overdrive-migrate
description: Use when upgrading an existing .overdrive workspace to the installed Overdrive version or adopting an existing task and its evidence.
---

# Overdrive migrate

Read applicable workspace instructions and follow the [storage and handoff conventions](../../references/task-state.md). Delivery requires a separate request.

## Upgrade the workspace

Use bare `$overdrive migrate` to bring an existing `.overdrive/` workspace up to the version of Overdrive loaded by the current harness.

1. From the project worktree, run the helper in the same installed Overdrive package as this subskill. For a project that predates Git, run it from the project directory.

   ```sh
   node "<installed-overdrive>/scripts/workspace.mjs" migrate
   ```

2. The helper [checks the workspace version](../overdrive-workspace-setup/SKILL.md#check-the-workspace-version), creates missing storage, updates the ignore rules, and rebuilds `.overdrive/review/index.html` with the installed assets before recording the supported version. Report the workspace path, version, refreshed review link, and any tracked generated paths. It preserves task records, roadmap source, frozen evidence, approval receipts, recurrence history, active guardrail state, and Git index and refs.
3. Report the helper's warning count and relevant warnings. The refreshed review's Overview lists all warnings when more detail is needed. Keep affected records at their existing paths. For a checkpoint that needs reconciliation, report its task, missing proof, and owner and recommend `migrate <task>` for that task. An unreadable or missing proof remains unresolved.
4. Report the next action with its owner. Use `status` to inspect an upgraded workspace, or open the shared review page. If `.overdrive/` is absent, recommend `init`. If the helper reports a conflicting path or other error, report the blocker and the safe action needed before retrying. Stop at the migration report.

## Adopt existing work

Use `$overdrive migrate <task>` for task adoption.

1. Identify the task from the explicit ID or name, the work already in context, or the only plausible existing task. Inspect existing Overdrive records first, then repo plans, issues or PR references, and Git state. If the task or worktree is ambiguous, list the plausible choices and ask the human to select one before writing. Once the target is clear, apply the workspace setup subskill's [storage preparation](../overdrive-workspace-setup/SKILL.md#prepare-storage). If storage is blocked, report the blocker and stop before writing the task record.
2. Reconcile the selected task's intent, scope, acceptance criteria, roadmap, plan, and decisions against the actual worktree, branch, base, candidate, and any relevant uncommitted changes. Preserve original records and working changes. Disambiguate unrelated edits and mark uncertain ownership. Use the existing task ID or assign one under the [naming rules](../../references/task-state.md#naming). Link the source records in [Context sources](../../references/task-state.md#context-sources). The JSON writer carries the live checkpoint forward while preserving its legacy Markdown source.
3. Carry forward explicit human acceptance only if it can be tied to the current roadmap scope and declared gate rules. Carry forward plan approval only if it applies to the exact current plan, including scope, checks, reviewer, and Git endpoint, under those rules. Match test, review, and CI evidence to the exact candidate, relevant base, and required checks. Link available evidence and mark stale, missing, failed, or unverifiable items open. For changes already made, record missing pre-edit maps, failing-test results, or test-file correction evidence. Preserve original chronology, including any earlier Floorplan artifact, and route unresolved prerequisites through the existing workflow. A later map or passing run cannot establish pre-edit history. Record the evidence as proven, reconstructed, or missing. Follow the [legacy disposition procedure](../../references/workflow-evidence.md#legacy-evidence) when the accepted Quality rules allow it.
4. Use the [checkpoint writer](../../references/task-state.md#record-a-checkpoint). Preserve the existing stage and record the earliest unresolved step as `recovery`, with its condition and owner. For a task with no checkpoint, initialize the stage supported by its verified evidence. Use `groom` for missing requirements, `grind` for a frozen paper-only roadmap, `plan` when an accepted delivery roadmap still needs an approved plan, and `resume` when the next delivery action is already authorized. Mark an exact current handoff complete only after verification. Report a blocker and ask its owner when evidence or a decision is still missing.
5. Report what was adopted, what approvals and evidence still apply, what remains open, and the next command and owner. Stop after reporting. Keep Git refs, hook state, source files, and test files untouched during adoption.
