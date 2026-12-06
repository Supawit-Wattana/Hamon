# Prepare storage

**Use when** another authorized operation needs workspace storage, such as task adoption.

**Inputs.** Confirm the target workdir and layout version using the loaded Overdrive package.

## Procedure

1. For storage-only operations such as task adoption, read applicable workspace instructions and apply the [version check](../../SKILL.md#check-the-workspace-version). Run the helper from the project worktree or, before Git exists, the chosen project directory. Use the installed package loaded by the harness.

   ```sh
   node "<installed-overdrive>/scripts/workspace.mjs" prepare
   ```

2. The helper resolves the active worktree, checks for conflicting paths, prepares `.overdrive/tasks/` and `.overdrive/scratch/`, and adds the required rules to `.overdrive/.gitignore` while preserving existing rules. It checks the effective Git rules and reports already tracked paths in the output. Report such paths for follow-up and keep the index intact. If preparation fails, report the blocker before writing task records or refreshing the review.

## Verify

Check the returned paths and tracked generated files. Report storage conflicts before the calling skill makes further writes.

## Stop

Return the storage result to the calling skill. On failure, stop with the blocker and its owner.
