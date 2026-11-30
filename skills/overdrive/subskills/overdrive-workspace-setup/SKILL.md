---
name: overdrive-workspace-setup
description: Use when initializing storage for an Overdrive workspace.
---

# Overdrive workspace setup

Use the parent [storage conventions](../../SKILL.md#workdir-storage).

## Initialize

For `$overdrive init`, [prepare storage](#prepare-storage), then run the [workspace review refresh helper](../../references/workspace-review.md) from the reported workdir. Report the workdir, paths prepared, shared review link, and next action with its owner. Use `migrate <task>` to adopt existing work, `status` to inspect an existing Overdrive queue, or `groom <request>` for new work. Leave roadmap, task, approval, and hook state creation to their owning procedures. Report Git and companion readiness for delivery using the [status check](../../references/workflow-evidence.md#roadmap-review-and-approve).

## Prepare storage

1. Read applicable workspace instructions. Run the helper from the project worktree or, before Git exists, the chosen project directory. Resolve the script from the installed Overdrive package loaded by the harness.

   ```sh
   node "<installed-overdrive>/scripts/workspace.mjs" prepare
   ```

2. The helper resolves the active worktree, checks for conflicting paths, prepares `.overdrive/tasks/` and `.overdrive/scratch/`, and adds the required rules to `.overdrive/.gitignore` while preserving existing rules. It checks the effective Git rules and reports already tracked paths in the output. Report such paths for follow-up and keep the index intact. If preparation fails, report the blocker before writing task records or refreshing the review.
