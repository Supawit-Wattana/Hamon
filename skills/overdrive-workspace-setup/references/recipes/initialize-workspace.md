# Initialize

**Use when** the owner requests workspace initialization.

**Inputs.** Use the selected workdir, its instructions, and the Overdrive package loaded by the harness.

## Procedure

1. Read applicable workspace instructions and [check the workspace version](../../SKILL.md#check-the-workspace-version) from the project worktree or, before Git exists, the chosen project directory. For `missing`, `legacy`, or `current`, run the setup helper using the same package.

   ```sh
   node "<installed-overdrive>/scripts/workspace.mjs" init
   ```

   It verifies the version again, [prepares storage](prepare-storage.md), and rebuilds the shared review from readable evidence in the same workdir. It records the supported layout version after success. Evidence directory conflicts appear in Overview alongside the surviving history. Keep the conflicting paths intact. If storage is blocked, report the path before proceeding.
2. Run the [status check](../../../overdrive/references/resume.md#inspect-or-resume-a-task) from the returned `workdir`. Report the workdir, paths prepared, tracked generated paths, shared review link, and delivery blockers before starting the document pass. Include the helper's evidence warning count and relevant paths. The review's Overview has the full list. For a missing, stale, or unreadable receipt, report the affected path and use `migrate <task>` for authorized reconciliation.
3. [Gather project context](gather-context.md) in the returned workdir. Resolve relative Markdown links from the document that contains them and structured evidence paths from the workdir. Summarize what you learned, any documents you could not read, and the next action with its owner. Use `status` to inspect an existing Overdrive queue or `groom <request>` for new work. Leave roadmap, task, approval, and hook state creation to their owning procedures.

## Verify

Check the returned layout version, paths, generated page, and evidence warnings. Report readiness before reading the project documents.

## Stop

Stop after the context summary and next action. The owning workflow handles any separate request to create a roadmap or task.
