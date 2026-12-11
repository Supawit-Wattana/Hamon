# Evidence roles and process boundaries

Evidence is a cited source that grounds an action, an observed result of an action, or a record retained for audit. Classify it by its role in the current action, rather than its filename or storage folder.

Apply the [shared guardrails](../../spin/references/guardrails.md#evidence-and-truthful-completion) across skill switches. Required current authority and results remain binding; a generated presentation cannot grant or replace them.

| Role | Purpose | Workflow effect |
|---|---|---|
| Action citation | Establish the action's basis, authority, scope, or relevant facts | A missing required citation can block its dependent action |
| Action result | Establish what actually happened for the relevant candidate and conditions | A missing or failed required result prevents its success claim or dependent transition |
| Audit evidence | Preserve history, traceability, presentation, and recovery context | Audit evidence must not block the process |

Questions, assumptions, conclusions, and recommendations are task context. Cite the sources and observations supporting them. Expected results remain expectations until observed. A digest checks the identity of saved bytes, while the actual source, observation, or owner decision establishes their meaning.

## Apply the boundary

Each action identifies its basis and reports its observed outcome. Keep audit records useful and proportional; report missing, stale, unreadable, or incomplete audit material as nonblocking diagnostics and continue eligible work. An audit issue does not create an approval gate, Spin hold, mandatory repair, or extra research loop. When a generated view is unavailable, share the underlying source and observed results directly so the human can still inspect the action.

An archived result may become a citation for a new action when that action actually depends on it. State the dependency and its required verification. Keep failed mandatory checks and missing authority visible in their action roles; labeling them audit does not satisfy those requirements.

A blocker names the dependent action, its required citation or result, the affected work, the unblock condition, and the next owner/action. Continue independent work within existing authorization. Negative research or experiment results can support the next investigation without being represented as a successful functional check.

Use [verification flow](verification-flow.md) to distinguish accepted behavior failures, workflow-control failures, test-environment/observation failures and audit failures, and to select relevant transition scenarios without adding approval gates.

## Current artifact mapping

- Accepted requirements, roadmap/plan approvals, required Design decisions, and prerequisite outcomes are citations for the actions they authorize or support.
- Required tests, current candidate findings, applicable architecture verification, and user feedback are results for the claims or transitions that depend on them. Preserve the frozen artifacts cited by those current records, including frozen HTML artifacts whose bytes carry the approved model.
- The generated shared `.hamon/review/index.html`, its presentation/freshness state, generated local handoff summaries, and unreferenced historical material are audit records. Their absence or rendering failure does not invalidate otherwise verified authority or results. Automatic refresh/export failures return audit warnings after saving valid records or preparing valid workspace storage. Refuse unsafe audit destinations without writing through them; continue the valid primary action.

When the user explicitly requests a viewer, export, or audit operation, report whether that requested action succeeded. Its failure does not pause unrelated delivery. Preserve existing approval and result verification; this policy removes audit-only prerequisites rather than rewriting accepted receipt bytes or weakening current evidence.
