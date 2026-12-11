---
name: hamon-specify
description: Use when project findings or a partial discovery draft need structured requirements, observable acceptance criteria, scope, constraints, and direction.
---

# Hamon Specify

Apply the [shared guardrail contract](../spin/references/guardrails.md) across stages and skill switches. Read it once per working context and reuse it when already loaded.

Use [Hamon's requirements model](../hamon/references/requirements.md) to turn the available idea, requirements and context into a structured unaccepted revision. Accept partial discovery and work incrementally; return unresolved framing questions to [Discover](../hamon-discover/SKILL.md) only where needed.

1. State the problem, intended users, outcomes and observable behavior. Refine the feature listing from the idea, requirements, and context, tracing features to criteria and scope.
2. Capture acceptance criteria, in/out scope, priorities, constraints and direction. Include **tech stack and deployment**: confirmed choices, preferences, local prerequisites and constraints, with alternatives or questions where intent is unresolved. First delivery runs on the user's local machine for manual testing; remote deployment is a separate later decision.
3. Research gaps needed to make intended behavior precise. Stop once the affected requirement can be stated and reviewed. Delegate engineering architecture, implementation choices and test design through [Spin](../spin/SKILL.md) to Overdrive, rather than choosing a roadmap here.
4. Apply [open-decision triage](../overdrive/references/open-decisions.md). Record priority, rationale, immediate need, authorized alternative and revisit condition. Medium/low decisions are nonblocking. Critical/high decisions block only affected work when needed now and no authorized alternative exists; continue independent work.
5. Freeze the unaccepted revision using Hamon's existing helper when presenting it for review or requesting technical feedback. Keep confirmed intent, research citations, assumptions and pending decisions distinct. Pass its exact path/binding to [Review](../hamon-review/SKILL.md).

Specify authors and amends intended behavior. It does not accept requirements, generate delivery cards or approve a plan. A clarification that changes an accepted commitment becomes a proposed amendment; preserve the governing revision and use Spin to identify affected delivery work. A response from Overdrive is advisory until incorporated by the responsible workflow. Main Hamon coordinates acceptance and handoff. [CSV example](examples/csv-date-range.md)
