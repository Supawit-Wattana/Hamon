---
name: overdrive-review
description: Use when Overdrive presents a roadmap, task plan, system design, or implementation architecture for review, audits a task candidate, or walks through roadmap progress.
---

# Hamon Overdrive Review

Use the active worktree’s [workspace review](../../references/workspace-review.md) at `.overdrive/review/index.html`. Link the exact tab and revision. Apply the [Review UI guardrails](../../references/workspace-review.md#review-ui-guardrails) at the owning gate.

- **Grooming** presents the exact proposed roadmap, its Mermaid diagram, and the Approve and Quality rules. Follow [Roadmap Review](references/roadmap.md).
- **Roadmap view corrections** start with the saved revision and its evidence. Follow [Correct the Roadmap view](references/roadmap.md#correct-the-roadmap-view).
- **Planning** presents the exact draft, its scope, and required checks in the [Plan tab](../../references/workspace-review.md#plan-review).
- **Design** follows [Prepare the system design review](../../references/workspace-review.md#prepare-the-system-design-review) to present the exact revision, decision, affected paths, and planned verification.
- **Delivery** prepares and verifies the architecture snapshot for the exact candidate before the Quality review. Follow [Prepare the architecture review](references/architecture.md#prepare-the-architecture-review).
- **`$overdrive review refresh`** runs the [refresh CLI](../../references/workspace-review.md#refresh-the-review-page), reports the page path and evidence warnings, and stops.
- **`$overdrive review <task>`** audits the candidate against the approved plan and declared Quality rules. Follow [Review the saved candidate](references/architecture.md#review-the-saved-candidate).
- **`$overdrive review`** walks through progress against the accepted roadmap. Follow [Progression Review](references/progression.md). The `progression review` command also routes here.

Candidate audits and progression walkthroughs use saved evidence and are read-only. Grooming and delivery own any required evidence generation, gate records, and Git handoff. End each review with the next action and its owner.

If a history reports **Needs reconciliation** for approval, follow the [current approval reconciliation procedure](../../references/workspace-review.md#reconcile-current-approval) with the workspace owner.

Use the [roadmap example](references/roadmap.md#worked-example) when you need a sample review page and its source records.
