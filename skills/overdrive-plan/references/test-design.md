# Design and count tests

Design the minimum suite coverage needed to prove the approved requirements and scope during `plan`. Put the suites, case and scenario list, and verifiers inside the versioned plan section of the existing task record so approval binds the list, counts, and expected outcomes. At implementation entry, check the list against the approved requirements and the [pre-edit implementation map](../../overdrive-implement/references/implementation.md#implementation-map). Use the accepted roadmap to determine which results are required and when.

## Design the repository suites

A **test suite** groups related tests under a shared setup and verifier. Inspect the repository's relevant suite boundaries, existing tests and fixtures, and local and CI commands. Use the existing suite that owns the behavior or interface and reuse its coverage and fixtures when they fit. Add a suite only when a required behavior needs a test layer or execution setup the existing suites cannot provide.

In the plan, record each affected suite, the in-scope requirements it verifies, relevant shared fixtures, and the commands and enforcement points for local and CI runs. Follow the repository's mandatory checks. When proposing suite organization for the whole repository, apply the same design to the agreed scope and record it in the repository's existing test documentation.

When presenting a System Design revision, include the planned suites and their scenario and case IDs in [Design → Test suite](../../overdrive-review/references/design-snapshots.md#design-snapshots) so reviewers can inspect the planned coverage before Approve. Keep the versioned plan as the source for approved test scope and verifiers.

## Derive coverage from the requirements

1. List the approved requirements, user journeys, and affected boundaries. **Design the happy path first.** Start with one representative successful scenario for the main in-scope journey and the cases needed to prove it. For an isolated rule, start with its normal valid case. Reuse any existing test that already proves the result. Add cases or scenarios for distinct required outcomes, relevant boundaries, and regressions indicated by the change. Keep an approved failure outcome in scope even when success is already covered. Clarify uncertain outcomes or input precision during grooming or plan review.
2. Select techniques that expose a difference in behavior. Combine techniques when a rule has both thresholds and interactions.

   | Technique | How to select cases |
   |---|---|
   | Equivalence partitioning | Select a representative from each relevant group of inputs that should behave alike, including invalid groups. |
   | Boundary value analysis | Test around each meaningful cutoff at the approved input precision. Include equality when it changes the outcome. |
   | Decision tables | Choose combinations that exercise distinct outcomes or precedence between rules. Combine conditions into one scenario when their interaction matters. |
   | State transition testing | Exercise required transitions and meaningful blocked transitions. Specify the starting state, action, and expected state or result. |
   | Error guessing | Use past failures and known failure modes to select realistic cases with an approved expected outcome. |

3. Choose the fastest repeatable layer that can prove each result. Use unit tests for isolated rules, integration or contract tests for boundaries, and feature tests for user-visible behavior across components. Add a test at a second layer only if it proves a different required behavior or boundary. If a required condition cannot be exercised reliably, classify the observation and restore approved verification within existing authority. Keep its dependent transition unavailable until verified. Use Plan Review when recovery needs changed approved terms or a human-owned choice.

For resumable or multi-stage work, select [relevant transition scenarios](../../overdrive/references/verification-flow.md#plan-relevant-transitions), including recovery or rejection paths the change touches. Record the starting identity/state, action, expected observable result and commitments that must survive. Include these in the existing named coverage; valid child refinement does not create another plan approval or a full review cycle per child.

A **test case** has a setup, input or action, condition under test, and independently observable expected result. A **test scenario** follows a user or business journey by combining relevant rules, inputs, or actions. Include the setup and final outcome of the journey and link the rule-level cases where that helps explain the coverage. Use realistic fixtures and control dependencies that would make results vary between runs. [Business rules and scenarios](https://sutthinaiseangsai.medium.com/53796a25bee4) · [Test design techniques](https://www.swpark.or.th/course-detail?cid=557) · [Testability and test layers](https://www.somkiat.cc/art-of-testing/)

## Freeze the denominators before Approve

Use a checklist or a table in the plan. Reuse assigned case and scenario IDs, and use the [ID helper](../../overdrive/references/task-state.md#naming) for new ones. Record the linked requirement, setup, input or action, expected outcome, test layer, and verifier. Link any reused test. Summarize the number of required case IDs and scenario IDs, their pass targets, and the accepted [Quality rule and enforcement point](../../overdrive/references/roadmap-rules.md#quality-gate-metrics).

- Count each independently asserted parameter row as one case when it has its own approved ID. Count each ID once across existing coverage, repeat runs, and techniques.
- Count each distinct approved journey as one scenario. Report case and scenario results against their own lists, even when they share inputs or one verifier runs both.
- Derive the counts from required coverage. When a category is inapplicable, explain its scope in the plan and use the approved verification for the task.
- Keep failed, skipped, and unobserved required IDs in the denominator. Credit a pass only when the result is verified for the current candidate. If a mandatory ID is missing from the verifier output, keep its evidence open.

Present the named list and counts at [Plan Review](../../overdrive-review/references/plan-review.md#plan-review). Bind named targets using the [shared test evidence contract](../../overdrive/references/quality-evidence.md#named-test-evidence). During implementation, route a finding that changes mandatory coverage, expected results, or an approved verifier to Plan Review. Route changes to an accepted Quality threshold, measurement method, timing, or roadmap scope to Roadmap Review. For previously approved plans, use the coverage and verifiers in the accepted plan and follow the same amendment routes when requirements change.

### Example for a delivery eligibility task

See the [delivery eligibility example](../examples/delivery-test-design.md) for named boundary cases, checkout scenarios, and the resulting pass counts.
