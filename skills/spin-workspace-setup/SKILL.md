---
name: spin-workspace-setup
description: Use when initializing a Hamon workspace, checking its layout version, or gathering existing project context.
---

# Spin workspace setup

Apply the [shared guardrail contract](../spin/references/guardrails.md) across stages and skill switches. Read it once per working context and reuse it when already loaded.

Use the [storage conventions](../overdrive/references/task-state.md#workdir-storage). [Report the outcome](../overdrive/references/task-state.md#report-the-outcome) within the selected operation's scope.

## Check the workspace version

The current layout is 4, stored under `.hamon/`. New workspaces use this layout. A legacy-only `.overdrive/` workspace remains usable through the compatible legacy layout until the owner explicitly requests migration; initialization and preparation do not relocate it. Layout-2 task writes remain compatible; layout-3 milestone writes remain compatible. Historical authority and evidence are not rewritten.

Run the helper from the selected project using the package loaded by the harness.

```sh
node "<installed-spin-workspace-setup>/scripts/workspace.mjs" inspect
```

This read-only check resolves the workdir, selects the existing workspace root and compares its `workspace.json` with the layout version supported by the loaded skill. Report the selected root, `version.status`, `version.workspace`, and `version.supported`. Both roots, a symlink root, or an interrupted migration are conflicts; report them rather than treating the project as empty.

| Status | Setup action |
|---|---|
| `missing` | Initialize the workspace when requested. |
| `legacy` | An existing workspace has no marker. Recognize and record the version after successful `init` or `migrate`, preserving saved evidence. |
| `current` | Continue normal setup checks. |
| `older` | Use supported legacy operations only when the compatibility result permits them; otherwise stop writes and point the owner to [workspace migration](../spin-migrate/SKILL.md#upgrade-the-workspace). |
| `newer` | Stop setup writes. Ask the owner to load a compatible Overdrive installation. |
| `invalid` | Stop setup writes. Report the marker path and ask the owner to restore a valid marker. |

Doctor reports the same root, layout status and recovery action. Writers, live authorization and explicit Review refreshes use the shared compatibility check and reject unsupported or invalid markers and storage conflicts. Existing unmarked legacy workspaces use the compatible legacy layout. Only [Spin Migrate](../spin-migrate/SKILL.md) relocates saved storage to layout 4. A migration journal blocks normal writes until the same migration command finishes recovery.

## Initialize

For `$spin init` (also `$hamon init` or `$overdrive init`), use [Initialize the workspace](references/recipes/initialize-workspace.md).

## Prepare storage

For storage-only setup called by another skill, use [Prepare storage](references/recipes/prepare-storage.md).

## Gather project context

For a context-only request or the document pass after readiness, read [Gather project context](references/recipes/gather-context.md) before exploring. Start with the root `README.md` and existing workspace documents and task records. Skip generated Review pages and scratch files. Report the layout status and exact source paths, then stop at the summary for a context-only request.

For a worked example, see the [CSV context-only example](examples/csv-date-range.md).

Shared service for Hamon and Overdrive. Follow [Spin command routing](../spin/references/operations.md). Own the mechanics only: route requirement intent/acceptance to Hamon and engineering readiness/evidence judgments to Overdrive. Preserve existing authorizations and do not turn setup or migration into delivery approval.
