---
name: overdrive-workspace-setup
description: Use when initializing storage for an Overdrive workspace.
---

# Overdrive workspace setup

Use the [storage conventions](../../references/task-state.md#workdir-storage).

## Initialize

1. Read applicable workspace instructions and run the helper from the project worktree or, before Git exists, the chosen project directory. Use the package loaded by the harness.

   ```sh
   node "<installed-overdrive>/scripts/workspace.mjs" init
   ```

   It [prepares storage](#prepare-storage) and rebuilds the shared review from readable evidence in the same workdir. Evidence directory conflicts appear in Overview alongside the surviving history. Keep the conflicting paths intact. If storage itself is blocked, report the path before proceeding.
2. Run the [status check](../../references/workflow-evidence.md#roadmap-review-and-approve) from the returned `workdir`. Report the workdir, paths prepared, tracked generated paths, shared review link, and delivery blockers before starting the document pass. Include the helper's evidence warning count and relevant paths. The review's Overview has the full list. For a missing, stale, or unreadable receipt, report the affected path and use `migrate <task>` for authorized reconciliation.
3. [Gather project context](#gather-project-context) in the returned workdir. Resolve relative Markdown links from the document that contains them and structured evidence paths from the workdir. Summarize what you learned, any documents you could not read, and the next action with its owner. Use `status` to inspect an existing Overdrive queue or `groom <request>` for new work. Leave roadmap, task, approval, and hook state creation to their owning procedures.

## Prepare storage

1. For storage-only operations such as task adoption, read applicable workspace instructions. Run the helper from the project worktree or, before Git exists, the chosen project directory. Resolve the script from the installed Overdrive package loaded by the harness.

   ```sh
   node "<installed-overdrive>/scripts/workspace.mjs" prepare
   ```

2. The helper resolves the active worktree, checks for conflicting paths, prepares `.overdrive/tasks/` and `.overdrive/scratch/`, and adds the required rules to `.overdrive/.gitignore` while preserving existing rules. It checks the effective Git rules and reports already tracked paths in the output. Report such paths for follow-up and keep the index intact. If preparation fails, report the blocker before writing task records or refreshing the review.

## Gather project context

For `init`, start this pass after reporting readiness. For a standalone context request, start in the resolved workdir. Discover and read all existing project documents there, including local drafts and existing Overdrive roadmaps and task records. Follow the project's navigation instructions. Treat dependency trees, build output, temporary files, and generated review pages as outside the document inventory.

Read in batches. Retain confirmed requirements, constraints, decisions, and open conflicts with source paths. For each document you cannot read, record its path and the blocker, then continue with the other documents. Report the number read and a concise summary with links to the sources.

Context gathering is read-only. Do not create or amend a roadmap, open tasks, or generate a Roadmap Review snapshot during this pass. For context-only requests, close the summary with the next action and its owner, or state that no action is pending.
