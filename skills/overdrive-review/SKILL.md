---
name: overdrive-review
description: Use when Overdrive presents a roadmap, task plan, system design, architecture, or infrastructure for review, audits a candidate, or walks through progress.
---

# Hamon Overdrive Review

Apply the [shared guardrail contract](../spin/references/guardrails.md) across stages and skill switches. Read it once per working context and reuse it when already loaded.

For delegated review use [shared Reviewer specializations](../spin/references/specialists.md#review-lenses). Technical review combines the applicable implementation, architecture, test, security and change lenses for an exact candidate. One worker can cover several lenses; separate substantial independent concerns when useful. Keep requirements intent review with Hamon. Findings contribute to existing Review/Quality rules without adding automatic approval gates.

For milestone records, use [milestone candidate review](../overdrive/references/milestone-workflow.md#execute-tasks-through-the-plan). Review the complete milestone candidate and exact governing plan/task set; child completion alone never proves Quality. Keep legacy task evidence separate.

Assess failed or incomplete checks using [verification flow](../overdrive/references/verification-flow.md). Verify actual execution, current bindings and applicable transition outcomes before a success claim; distinguish required result gaps from nonblocking audit failures.

Own engineering assessment and review findings. [Spin Review](../spin-review/SKILL.md) owns the shared UI and its local presentation/decision transport. Use the active worktree’s `.hamon/review/index.html`. Link the exact tab and revision. Select the mode from [command routing](../overdrive/references/commands.md#resolve-the-request) or the authorized calling stage. See the [tab guide](../spin-review/references/workspace-review.md#review-tabs).

## Inspect saved evidence

For a candidate audit, resolve the task or exact candidate from the request and saved evidence. If the target remains missing or ambiguous, ask the workspace owner to identify it. [Audit the saved candidate](references/architecture.md#review-the-saved-candidate) against the approved plan and declared Quality rules. For a progression request, [review progress](references/progression.md) against the accepted roadmap. Open a saved Infrastructure revision when it answers the request. This mode is read-only. Report any missing or stale evidence and the next action and owner.

## Refresh the page

Run the [refresh CLI](references/review-cli.md#refresh-the-review-page). It writes only the generated Review page. Report its path, evidence warnings, and next action, then stop.

## Prepare review evidence

Use the calling stage's authorization and stopping point. At a gate decision, apply the [Review UI guardrails](../overdrive/references/review-cli.md#review-ui-guardrails). The calling stage owns the checkpoint, gate decisions, and Git actions.

Use the recorder's exact saved path, including when it reuses a revision with no material changes. Keep decisions attached to the revision reviewed. [Revision rules](../spin-review/references/workspace-review.md#save-a-changed-revision)

- **Grooming** presents the exact proposed roadmap, its Mermaid diagram, and the Approve and Quality rules. Follow [Roadmap Review](references/roadmap.md).
- **Planning** presents the exact draft, its scope, and required checks in the [Plan tab](references/plan-review.md#plan-review).
- **Design** uses [Design snapshots](references/design-snapshots.md#design-snapshots) to present the exact revision, decision, affected paths, and planned verification. For design authoring, use [System Design](../overdrive-plan/references/system-design.md#prepare-the-system-design-review).
- **Delivery** prepares and verifies the architecture snapshot for the exact candidate before the Quality review. Follow [Prepare the architecture review](references/architecture.md#prepare-the-architecture-review).
- **Infrastructure** uses [Terraform evidence](references/recipes/terraform-evidence.md) when authorized to save a revision from state, plan, or parsed IaC inputs.

## Correct the Roadmap view

Start with the saved revision and follow [Correct the Roadmap view](references/roadmap.md#correct-the-roadmap-view). Use page refresh for a display-only correction and the owning review for a change to the roadmap itself. For a read-only inspection, report the mismatch and its owner.

## Report the outcome

Use the shared [outcome and next action](../overdrive/references/task-state.md#report-the-outcome).

If a history reports **Needs reconciliation** for approval, report the warning and its owner during inspection or refresh. Use the [approval reconciliation procedure](../spin-review/references/workspace-review.md#reconcile-current-approval) only within authorized reconciliation.

Use the [roadmap example](examples/roadmap-history.md) when you need a sample review page and its source records.

For a worked example, see the [CSV candidate audit example](examples/csv-date-range.md).
