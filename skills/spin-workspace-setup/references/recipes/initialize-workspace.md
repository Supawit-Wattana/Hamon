# Initialize

**Use when** the owner requests workspace initialization.

**Inputs.** Use the selected workdir, its instructions, and the Overdrive package loaded by the harness.

Follow the [shared setup boundary](../../../spin/references/guardrails.md#project-settings-and-enforcement). Initialization does not opt in to required hooks, change settings or grant requirement/delivery approval.

## Procedure

1. Read applicable workspace instructions and [check the workspace version](../../SKILL.md#check-the-workspace-version) from the project worktree or, before Git exists, the chosen project directory. For a missing workspace, a compatible legacy workspace or a current workspace, run the setup helper using the same package. Report conflicts before writing.

   ```sh
   node "<installed-spin-workspace-setup>/scripts/workspace.mjs" init
   ```

   It verifies the version again, [prepares storage](prepare-storage.md), and rebuilds the shared review from readable evidence in the same workdir. For a new workspace it records `.hamon/workspace.json` schema version 4 after valid storage preparation. Compatible legacy-only `.overdrive/` storage stays at its selected root and layout until explicit Spin migration; initialization does not relocate evidence. A failed automatic audit refresh is a warning and does not block initialization. Evidence directory conflicts appear in Overview alongside the surviving history. Keep the conflicting paths intact. If storage is blocked, report the path before proceeding.
2. Run the [status check](../../../overdrive/references/resume.md#inspect-or-resume-a-task) from the returned `workdir`. Report the workdir, paths prepared, tracked generated paths, delivery blockers, and the shared review link only when the helper returned a successfully refreshed `review` path before starting the document pass. Include the helper's evidence warning count and relevant paths. When rendering succeeded, the review's Overview has the full list. Otherwise report the audit warning and link relevant canonical or frozen records directly. For a missing, stale, or unreadable receipt, report the affected path and use `migrate <task>` for authorized reconciliation.
3. [Gather project context](gather-context.md) in the returned workdir. Resolve relative Markdown links from the document that contains them and structured evidence paths from the workdir. Summarize what you learned, any documents you could not read, and the next action with its owner. Suggest Hamon for a new idea or changed intent; inspect the applicable milestone or legacy checkpoint for existing delivery. Leave roadmap, task, approval, and hook state creation to their owning procedures.

## Verify

Check the returned layout version, paths, generated page, and evidence warnings. Report readiness before reading the project documents.

## Stop

Stop after the context summary and next action. The owning workflow handles any separate request to create a roadmap or task.
