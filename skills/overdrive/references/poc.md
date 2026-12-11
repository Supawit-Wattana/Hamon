# Research-led local proof of concept

Use for an agreed proof of concept (POC): a research-led, runnable local experiment that investigates an ambiguous idea, architecture, or design and produces evidence for the next decision. Its output is a demonstrated local candidate plus a recommendation on what to continue, change, or investigate further.

Apply the [shared guardrails](../../spin/references/guardrails.md). Use existing exploration authority, keep required checks, and distinguish experiment findings from requirement acceptance and actual manual feedback. Missing optional hooks do not add a POC prerequisite; preserve any standing required policy.

## Frame the experiment

Start with Hamon's accepted question, scope, success criteria, constraints, and direction. Identify the uncertainty being tested and the smallest local behavior that can resolve it. Architecture and design may remain working hypotheses within the agreed exploration boundary.

Use workspace evidence, authoritative documentation, web search, or deeper research according to the question. Investigate conflicting findings or consequential unknowns in more depth. Record the sources, relevant versions or conditions, and which claim each finding supports. Research informs product choices; unresolved intended behavior goes to Hamon and its named owner through Spin.

In Plan, specify the allowed scope, relevant checks, exploration limits, and reversible technical choices delegated to Overdrive. Bound experiments before executing them. Stop research when there is sufficient evidence for the next bounded experiment or decision; report remaining uncertainty when evidence is insufficient.

## Evidence boundary

Apply [evidence roles](evidence-roles.md): cite the basis of each action, record its observed result, and retain other records for nonblocking audit. Questions, assumptions, decisions, and conclusions provide context rather than proving themselves. Keep these five parts in the existing plan, task record, or handoff, linking the underlying artifacts:

| Package part | Purpose |
|---|---|
| Question and success criteria | Establish what uncertainty the POC must resolve |
| Research findings and sources | Support the approach and explain relevant alternatives |
| Working assumptions and decisions | Distinguish confirmed facts from choices being tested |
| Local results and user feedback | Record observed behavior, relevant automated checks, failures, limitations, and untested areas |
| Conclusion and recommendation | State what is supported, rejected, or inconclusive and the next justified step |

Include evidence when it resolves the question, reproduces a result, supports the recommendation, or preserves required workflow verification and recovery. Add benchmarks, integration evidence, or architecture detail when the question depends on them. Defer unrelated production studies, speculative scale work, and exhaustive documentation. Size each part to the experiment rather than creating a separate report for every row.

Keep experiment completion separate from hypothesis support. An unsuccessful or inconclusive experiment can inform the next decision; an unmet mandatory acceptance criterion or Quality check remains unmet. Record actual user feedback separately from the agent's observations and leave manual testing pending until the user reports it.

## Decision boundary

Apply [open-decision triage](open-decisions.md) to current POC impact, urgency, dependencies, and reversibility. Defer medium/low choices. Critical/high priority alone does not block an experiment: its answer must be needed now with no authorized alternative. Preserve required product authority and constraints.

| Decision | Authority |
|---|---|
| Intended outcome, scope, success criteria, and accepted constraints | The user or named requirement owner through Hamon |
| Selecting or replacing a reversible local technical approach within accepted direction and approved exploration terms | Overdrive; record a short rationale and the supporting evidence |
| Changed intent, conflicting direction, or work outside the approved scope | Return through Spin to the owning requirement or delivery review |
| Future hosting, production scale, or release operations that do not affect the local question | Defer to a later approved phase |

Carry delegated choices into the approved plan so routine local exploration can proceed without repeatedly asking the owner. A changed approved contract, check, or endpoint follows its existing amendment route. A recommendation to continue beyond the POC is presented to the owner for a decision.

## Verify and stop

Follow the [local manual testing boundary](delivery.md#first-delivery-local-manual-testing): demonstrate the candidate locally, provide run instructions and manual test steps, and report known limitations. Retain TDD and the applicable approval, Blueprint, candidate review, Quality, and handoff evidence. Audit evidence must not block the process. Keep required current action citations and results verified; report audit gaps as diagnostics without inventing extra gates.

Present the local candidate, conclusion, and recommendation, then wait for the user's manual feedback and next decision. Remote delivery remains a later separately approved phase.
