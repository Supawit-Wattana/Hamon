---
name: spin-migrate
description: Use when explicitly migrating a legacy .overdrive workspace to Hamon domain storage, upgrading its layout, or adopting an existing task and its evidence.
---

# Spin migrate

Apply the [shared guardrail contract](../spin/references/guardrails.md) across stages and skill switches. Read it once per working context and reuse it when already loaded.

For new milestones, use [the typed milestone workflow](../overdrive/references/milestone-workflow.md). Layout migration changes mechanics only. Explicit one-to-one adoption preserves the legacy checkpoint and requires the actual owner, exact new accepted milestone/plan and released legacy guardrail; never consolidate or reinterpret old tasks silently.

Read applicable workspace instructions and follow the [storage conventions](../overdrive/references/task-state.md#workdir-storage). Delivery requires a separate request. [Report the outcome](../overdrive/references/task-state.md#report-the-outcome) after the selected recipe.

## Upgrade the workspace

For bare `$spin migrate` (also `$hamon migrate` or `$overdrive migrate`), use [Upgrade the workspace](references/recipes/upgrade-workspace.md).

Spin Migrate owns the explicit move to `.hamon/` layout 4. Run `node "<installed-spin-workspace-setup>/scripts/workspace.mjs" migrate` from the selected project. Preserve saved bytes, digests, terms and approval meaning through path aliases; migration creates no delivery approval or task reset. Normal setup does not perform this migration.

## Adopt existing work

For `$spin migrate <task>` (also Hamon and Overdrive aliases), use [Adopt or reconcile a task](references/recipes/adopt-task.md).

For a worked example, see the [CSV workspace migration example](examples/csv-date-range.md).

Shared service for Hamon and Overdrive. Follow [Spin command routing](../spin/references/operations.md). Own the mechanics only: route requirement intent/acceptance to Hamon and engineering readiness/evidence judgments to Overdrive. Preserve existing authorizations and do not turn setup or migration into delivery approval.
