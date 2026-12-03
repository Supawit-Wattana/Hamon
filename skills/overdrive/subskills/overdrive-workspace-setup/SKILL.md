---
name: overdrive-workspace-setup
description: Use when initializing an Overdrive workspace, checking its layout version, or gathering existing project context.
---

# Overdrive workspace setup

Use the [storage conventions](../../references/task-state.md#workdir-storage).

## Check the workspace version

Run the helper from the selected project using the package loaded by the harness.

```sh
node "<installed-overdrive>/scripts/workspace.mjs" inspect
```

This read-only check resolves the workdir and compares `.overdrive/workspace.json` with the layout version supported by the loaded skill. Report `version.status`, `version.workspace`, and `version.supported`.

| Status | Setup action |
|---|---|
| `missing` | Initialize the workspace when requested. |
| `legacy` | An existing workspace has no marker. Recognize and record the version after successful `init` or `migrate`, preserving saved evidence. |
| `current` | Continue normal setup checks. |
| `older` | Stop setup writes and point the owner to [workspace migration](../overdrive-migrate/SKILL.md#upgrade-the-workspace). |
| `newer` | Stop setup writes. Ask the owner to load a compatible Overdrive installation. |
| `invalid` | Stop setup writes. Report the marker path and ask the owner to restore a valid marker. |

## Initialize

1. Read applicable workspace instructions and [check the workspace version](#check-the-workspace-version) from the project worktree or, before Git exists, the chosen project directory. For `missing`, `legacy`, or `current`, run the setup helper using the same package.

   ```sh
   node "<installed-overdrive>/scripts/workspace.mjs" init
   ```

   It verifies the version again, [prepares storage](#prepare-storage), and rebuilds the shared review from readable evidence in the same workdir. It records the supported layout version after success. Evidence directory conflicts appear in Overview alongside the surviving history. Keep the conflicting paths intact. If storage is blocked, report the path before proceeding.
2. Run the [status check](../../references/workflow-evidence.md#roadmap-review-and-approve) from the returned `workdir`. Report the workdir, paths prepared, tracked generated paths, shared review link, and delivery blockers before starting the document pass. Include the helper's evidence warning count and relevant paths. The review's Overview has the full list. For a missing, stale, or unreadable receipt, report the affected path and use `migrate <task>` for authorized reconciliation.
3. [Gather project context](#gather-project-context) in the returned workdir. Resolve relative Markdown links from the document that contains them and structured evidence paths from the workdir. Summarize what you learned, any documents you could not read, and the next action with its owner. Use `status` to inspect an existing Overdrive queue or `groom <request>` for new work. Leave roadmap, task, approval, and hook state creation to their owning procedures.

## Prepare storage

1. For storage-only operations such as task adoption, read applicable workspace instructions and apply the [version check](#check-the-workspace-version). Run the helper from the project worktree or, before Git exists, the chosen project directory. Use the installed package loaded by the harness.

   ```sh
   node "<installed-overdrive>/scripts/workspace.mjs" prepare
   ```

2. The helper resolves the active worktree, checks for conflicting paths, prepares `.overdrive/tasks/` and `.overdrive/scratch/`, and adds the required rules to `.overdrive/.gitignore` while preserving existing rules. It checks the effective Git rules and reports already tracked paths in the output. Report such paths for follow-up and keep the index intact. If preparation fails, report the blocker before writing task records or refreshing the review.

## Gather project context

For `init`, start this pass after reporting readiness. For a standalone context request, [check the workspace version](#check-the-workspace-version) and include it in the summary. A version mismatch can guide the next action while the document pass stays read-only. Read existing project documents in the resolved workdir, including local drafts and saved Overdrive roadmaps and task records. Follow the project's navigation instructions. Treat dependency trees, build output, temporary files, and generated review pages as outside the document inventory.

Read in batches. Retain confirmed requirements, constraints, decisions, and open conflicts with source paths. For each document you cannot read, record its path and the blocker, then continue with the other documents. Report the number read and a concise summary with links to the sources.

Context gathering is read-only. Do not create or amend a roadmap, open tasks, or generate a Roadmap Review snapshot during this pass. For context-only requests, close the summary with the next action and its owner, or state that no action is pending.
