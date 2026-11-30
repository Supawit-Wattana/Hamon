---
name: overdrive-workspace-setup
description: Use when initializing storage for an Overdrive workspace.
---

# Overdrive workspace setup

Use the parent [storage conventions](../../SKILL.md#workdir-storage).

## Initialize

For `$overdrive init`, [prepare storage](#prepare-storage), then run the [workspace review refresh helper](../../references/workspace-review.md). Report the workdir, paths created or reused, shared review link, and next action with its owner. Use `migrate <task>` to adopt existing work, `status` to inspect an existing Overdrive queue, or `groom <request>` for new work. Leave roadmap, task, approval, and hook state creation to their owning procedures. Report Git and companion readiness for delivery using the [status check](../../references/workflow-evidence.md#roadmap-review-and-approve).

## Prepare storage

1. Read applicable workspace instructions. Use the active Git worktree root, including when invoked from a subdirectory or a linked worktree. If Git is absent, use the chosen project directory.
2. Ensure `.overdrive/tasks/` and `.overdrive/scratch/` exist. In `.overdrive/.gitignore`, add missing `/scratch/`, `/review/`, and `/guardrail.json` entries on their own lines while preserving existing rules. If a later negation cancels a rule, append the required ignore rule after it. Before making changes, check for conflicting paths and symlinks that lead outside the worktree. Treat a symlinked `.overdrive/` or `.overdrive/.gitignore` as a conflict because Git cannot use the ignore file there. Report blockers and preserve existing paths.
3. From the Git worktree root, use `git check-ignore --no-index -q -- <path>` separately for `.overdrive/scratch/`, `.overdrive/review/`, and `.overdrive/guardrail.json`. Use `-v` in place of `-q` to diagnose a missing ignore rule. Check whether any location is already tracked with `git ls-files -- .overdrive/scratch/ .overdrive/review/ .overdrive/guardrail.json` and report tracked paths for follow-up. Leave the index untouched. Before Git exists, verify the directory and ignore file contents directly.
