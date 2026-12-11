---
name: spin-review
description: Use when opening the central workspace review UI, inspecting cross-workflow decisions and evidence, refreshing its projection, or serving interactive local reviews.
---

# Spin central review

Apply the [shared guardrail contract](../spin/references/guardrails.md) across stages and skill switches. Read it once per working context and reuse it when already loaded.

For new milestones, use [the typed milestone workflow](../overdrive/references/milestone-workflow.md). Roadmap shows milestones; each governing Plan defaults to its compact Tasks view with TDD progress, scoped holds and exact trace links. Keep legacy plans on Document and offline exports read-only. Overview and exchange details use compact grouped layouts; the review queue scrolls independently, and requirements/exchanges paginate without changing evidence or decision scope. Use the [view guide](references/workspace-review.md) for controls and exact-link behavior.

Own the shared review surface for Hamon requirements, Overdrive delivery, and Spin exchanges. The canonical source remains the workspace's domain records. The shared UI uses a precompiled Svelte application in one standalone HTML file; installed workflows need no frontend build tooling. Use the selected workspace and the same installed sibling bundle.

- `review` opens/inspects the [central view](references/recipes/inspect.md), preserving exact target/revision links.
- `review refresh` [rebuilds the audit projection](references/recipes/refresh.md) and reports warnings.
- `review serve` [starts the local interactive UI](references/recipes/serve.md). Explicit human submissions go through the owning domain validators; viewing or an agent recommendation cannot approve work.

[Hamon Review](../hamon-review/SKILL.md) assesses intended behavior and requirements. [Overdrive Review](../overdrive-review/SKILL.md) assesses engineering evidence and readiness. Presentation does not transfer either authority. Keep original command scope and stopping points across switches. Existing Overdrive commands remain compatible; shared CLI wrappers preserve old entrypoints.

A missing/stale UI or automatic refresh warning does not block a valid canonical decision or independently authorized work. Preserve exact evidence, independent holds, and nonblocking deferred medium/low decisions. First delivery stays local for manual testing. See the [shared view guide](references/workspace-review.md) and [decision boundaries](references/decisions.md) and the [worked example](examples/csv-date-range.md).
