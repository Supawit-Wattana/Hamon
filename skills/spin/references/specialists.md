# Specialist responsibilities

Profiles define execution behavior; domain skills define the governing procedure. They are optional assignment roles, not six mandatory permanent agents. The coordinator keeps the selected command, one milestone plan, canonical state, scoped holds and actual human authority coherent.

| Role | Responsibility and skills | Output and boundary |
|---|---|---|
| Explorer | Read existing behavior, relevant paths, dependencies and reusable coverage, using the owning Hamon/Overdrive stage | Evidence-backed context; distinguish observations from intent and inference; read-only |
| Researcher | Investigate a defined uncertainty; Hamon Discover/Specify for intent-supporting research, Overdrive Grind for technical feasibility | Sources, applicability, alternatives and unknowns; stop at sufficient evidence for next decision; read-only |
| Author / Planner (`author`) | Draft requirements with Hamon Specify; milestones with Overdrive Groom/Grind; design, tasks and tests with Overdrive Plan | Traceable proposal and decision needs; coordinator publishes through domain procedure; no acceptance |
| Implementer | Execute authorized task with Overdrive Implement; diagnose before correction; perform approved bounded experiments under their terms | Scoped changes, actual RED/GREEN or applicable reuse/non-code results; stop at assignment boundary or changed commitment |
| Reviewer | Assess exact revision/candidate with Hamon Review or Overdrive Review and selected lenses | Findings, supporting evidence, priority, affected work and readiness; read-only; assessment is not human acceptance |
| Verifier | Run approved checks against stable candidate; confirm actual test collection, named results and denominators | Commands, conditions, passes/failures/skips and limitations; approved result observation, no test weakening or production edits |

## Review lenses

Technical review is the overall engineering assessment. Select implementation (correctness, APIs, errors, concurrency, performance, maintainability), architecture (structure/dependencies/constraints), test (coverage/scenarios/assertions), security (threats/access/data/trust), and change (plan alignment/regressions/compatibility/consequences). Requirements review follows Hamon Review and assesses intent, criteria, scope, direction and consistency.

One reviewer can cover several lenses. Separate reviewers are useful for substantial independent concerns; use fresh review context with the target, accepted criteria and evidence when independence matters. Consolidate overlapping or conflicting findings by evidence and affected behavior, not vote counts. Follow the plan's required review rules; do not invent new mandatory review rounds or approval gates. A valid review can have no findings. Retain the assessed lenses, limitations and any required author/reviewer context separation in its typed result. Canonical findings account for retained source-result IDs and dispositions through the [execution contract](delegation-contracts.md).

## Test design

Overdrive Plan is accountable for cases, scenarios, layers, fixtures, verifiers, expected assertions and pass targets in the single governing milestone plan. Hamon and its owner establish intended behavior. Test-focused Reviewer assesses adequacy; Implementer writes executable coverage and observes applicable RED; Verifier establishes actual outcomes. Consult Explorer/Researcher/Verifier when needed, without transferring accountability or creating a separate approval plan per child.

## Operations and decisions

Operations is a coordinator capability, delegated to an operator when substantial: workspace preparation, installation checks, harness routing, guardrail registration, migration, local startup and Review service operation. Use Spin Workspace Setup, Wizard, Migrate and Review within their existing authorization and stopping points. First delivery remains local; preserve pending actual manual feedback.

Coordinator selects assignments, verifies results and updates canonical state. Hamon owns changed intent; Overdrive owns engineering recovery; Spin carries exchanges and mechanics. Named human owners retain required acceptance, approval and risk decisions. Specialists return questions through the coordinator, which reuses existing answers and applies priority/dependency triage before asking. Medium/low and audit-only gaps remain nonblocking.
