# Adopt existing work

**Use when** the owner requests adoption of existing work or reconciliation of a task’s evidence.

**Inputs.** Identify the exact task, executing worktree, existing records, and current Git state.

## Procedure

Use `$spin migrate <task>` for task adoption; `$hamon migrate <task>` and `$overdrive migrate <task>` are equal aliases.

1. Identify the task from the explicit ID or name, the work already in context, or the only plausible existing task. Inspect existing Overdrive records first, then repo plans, issues or PR references, and Git state. If the task or worktree is ambiguous, list the plausible choices and ask the human to select one before writing. Once the target is clear, apply the workspace setup subskill's [storage preparation](../../../spin-workspace-setup/SKILL.md#prepare-storage). If storage is blocked, report the blocker and stop before writing the task record.
2. Collect the selected task's intent, scope, acceptance criteria, roadmap, plan, and decisions alongside the actual worktree, branch, base, candidate, and relevant uncommitted changes. Route requirement intent/acceptance gaps to Hamon and engineering plan/check/candidate reconciliation to Overdrive; assemble their verified results. Preserve original records and working changes. Disambiguate unrelated edits and mark uncertain ownership. Use the existing task ID or assign one with the [ID helper](../../../overdrive/references/task-state.md#naming). Link the source records in [Context sources](../../../overdrive/references/task-state.md#context-sources). The JSON writer carries the live checkpoint forward while preserving its legacy Markdown source.
3. Carry forward explicit human acceptance only if it can be tied to the current roadmap scope and declared gate rules. Carry forward plan approval only if it applies to the exact current plan, including scope, checks, reviewer, and Git endpoint, under those rules. Match test, review, and CI evidence to the exact candidate, relevant base, and required checks. Link available evidence and mark stale, missing, failed, or unverifiable items open. For changes already made, record missing pre-edit maps, failing-test results, or test-file correction evidence. Preserve original chronology, including any earlier Floorplan artifact, and route unresolved prerequisites through the existing workflow. A later map or passing run cannot establish pre-edit history. Record the evidence as proven, reconstructed, or missing. Follow the [legacy disposition procedure](../../../overdrive/references/workflow-evidence.md#legacy-evidence) when the accepted Quality rules allow it.
4. Use the [checkpoint writer](../../../overdrive/references/task-state.md#record-a-checkpoint). Preserve the existing stage and record the earliest unresolved step as `recovery`, with its condition and owner. For a task with no checkpoint, use the [stage supported by verified evidence](../../../overdrive/references/task-state.md#stage-transitions). Use Hamon through Spin for missing product intent; preserve an existing legacy accepted roadmap without inventing a Hamon handoff. Let Overdrive select `groom` for engineering roadmap gaps, `grind` for a frozen paper-only roadmap, and `plan` when an accepted delivery roadmap still needs an approved plan. Mark an exact current handoff complete only after verification. Keep Git refs, hook state, source files, and tests intact during adoption.

## Verify

Check each carried-forward proof against the precise roadmap, plan, base, candidate, and endpoint it applies to. Verify the saved checkpoint and inspect its reported unresolved items.

## Stop

Report what was adopted, which approvals and evidence still apply, and any blocker. Offer `resume` as the next command when further delivery is authorized. Stop at the adoption report.

Spin coordinates evidence adoption only. Use Hamon to resolve requirement intent/acceptance gaps and Overdrive to validate engineering stage, plan, checks and candidate readiness. Preserve missing or stale proofs as findings; do not fabricate approval, rewrite historical acceptance, or restart independent work.
