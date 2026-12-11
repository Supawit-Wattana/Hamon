---
name: hamon-review
description: Use when a specific project requirements revision needs an intent, scope, consistency, or readiness review before human acceptance or handoff.
---

# Hamon Review

Apply the [shared guardrail contract](../spin/references/guardrails.md) across stages and skill switches. Read it once per working context and reuse it when already loaded.

Inspect the **exact revision** requested, using [Hamon's requirements contract](../hamon/references/requirements.md) and `node <hamon>/scripts/requirements.mjs inspect <revision-path>`. Read referenced context and existing decisions; compare with the user's intended outcome, not an invented ideal process.

Check feature coverage from idea, requirements, and context; observable criteria; scope; constraints; tech stack and deployment direction; decision ownership and triage; and consistency with any accepted commitment. Identify unresolved critical/high decisions needed now without an authorized alternative. Keep medium/low questions deferred and continue independent work. Audit evidence must not block readiness.

Report the exact revision binding, findings with affected requirements and priority, readiness within the requested scope, and next owner/action. A review can conclude ready with nonblocking open decisions. If work is incomplete, return affected items to [Specify](../hamon-specify/SKILL.md) or framing questions to [Discover](../hamon-discover/SKILL.md). If the requested revision changes during review, identify the change and review the new exact revision before claiming readiness for it.

Review is an assessment, not acceptance. Do not create an acceptance receipt, infer consent from silence, or automatically hand off. Main [Hamon](../hamon/SKILL.md) records/verifies the authorized human's explicit acceptance for that exact revision with the existing helper, then sends the accepted requirements, feature listing and direction through [Spin](../spin/SKILL.md) to Overdrive. A human already accepting an exact revision does not need to repeat consent due to this stage. Engineering readiness, test sufficiency, architecture and delivery-plan review remain Overdrive's responsibility. [CSV example](examples/csv-date-range.md)

Present exact requirement revisions through [Spin Review](../spin-review/SKILL.md). Human UI acceptance invokes Hamon’s existing validator/writer; requirements assessment and acceptance semantics stay in Hamon.
