---
name: overdrive-workspace-setup
description: Use when initializing an Overdrive workspace, checking its layout version, or gathering existing project context.
---

# Overdrive workspace setup

Use the [storage conventions](../overdrive/references/task-state.md#workdir-storage). [Report the outcome](../overdrive/references/task-state.md#report-the-outcome) within the selected operation's scope.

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

Doctor reports the same layout status and recovery action. Workspace record writers, live plan authorization, and explicit review refreshes reject older, newer, or invalid markers. Layout migration handles older markers. Checkpoint inspection and historical evidence reads remain available. Existing workspaces without a marker can continue through the compatible layout until `init` or `migrate` records it.

## Initialize

For `$overdrive init`, use [Initialize the workspace](references/recipes/initialize-workspace.md).

## Prepare storage

For storage-only setup called by another skill, use [Prepare storage](references/recipes/prepare-storage.md).

## Gather project context

For a context-only request or the document pass after readiness, read [Gather project context](references/recipes/gather-context.md) before exploring. Start with the root `README.md` and existing workspace documents and task records. Skip generated Review pages and scratch files. Report the layout status and exact source paths, then stop at the summary for a context-only request.

For a worked example, see the [CSV context-only example](examples/csv-date-range.md).
