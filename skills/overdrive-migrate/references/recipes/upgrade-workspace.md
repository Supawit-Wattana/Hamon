# Upgrade the workspace

**Use when** the owner requests migration of an existing workspace to the layout supported by the loaded package.

**Inputs.** Resolve the workdir and installed package. Use the workspace marker and existing evidence to diagnose the starting layout.

## Procedure

Use bare `$overdrive migrate` to bring an existing `.overdrive/` workspace up to the version of Overdrive loaded by the current harness.

1. From the project worktree, run the helper in the same installed Overdrive package as this subskill. For a project that predates Git, run it from the project directory.

   ```sh
   node "<installed-overdrive>/scripts/workspace.mjs" migrate
   ```

2. The helper [checks the workspace version](../../../overdrive-workspace-setup/SKILL.md#check-the-workspace-version), creates missing storage, updates the ignore rules, and rebuilds `.overdrive/review/index.html` with the installed assets before recording the supported version. Report the workspace path, version, refreshed review link, and any tracked generated paths. It preserves task records, roadmap source, frozen evidence, approval receipts, recurrence history, active guardrail state, and Git index and refs.
3. Report the helper's warning count and relevant warnings. The refreshed review's Overview lists all warnings when more detail is needed. Keep affected records at their existing paths. For a checkpoint that needs reconciliation, report its task, missing proof, and owner and recommend `migrate <task>` for that task. An unreadable or missing proof remains unresolved.
4. Report the next action with its owner. Use `status` to inspect an upgraded workspace, or open the shared review page. If `.overdrive/` is absent, recommend `init`. If the helper reports a conflicting path or other error, report the blocker and the safe action needed before retrying. Stop at the migration report.

## Verify

Check the returned layout version and shared Review page. Use Overview to locate any unresolved evidence warnings.

## Stop

Stop at the migration report. Use `status` or open Review for an upgraded workspace. Report conflicts or missing evidence with the next action and owner.
