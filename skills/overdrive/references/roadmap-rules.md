# Roadmap readiness and gate rules

Legacy task reference. For milestone records, use [milestone delivery](milestone-workflow.md). Choose the route by record type.

## Quality Gate metrics

Tie each applicable Quality target to a requirement, criterion, or mandatory check. Specify a reproducible metric, unit or denominator, numeric comparison or range, verifier, and conditions. Include the baseline for changes or regressions, the decider, and the routes for failure and missing evidence.

Use targets supported by the requirements, repo policy, or observed baseline. For example, require `4/4 approved CSV scenarios passing` with the named test suite as evidence. Express a required human review as `1/1 approvals from the designated reviewer` and retain the named decision and candidate proof. Put an unsettled target or measurement method in the roadmap's open decisions and keep the affected task blocked until it is verifiable.

For functional coverage, identify the rules, user journeys, and failure outcomes the task needs to prove. If the detailed list belongs in the task plan, declare a target such as `100% of the required scenario IDs in the approved plan passing` and name the verification method. If Roadmap Review fixes a numeric count, derive it from an enumerated list. Complete the [exact test design and counts](../../overdrive-plan/references/test-design.md#freeze-the-denominators-before-approve) before plan approval.

For a named test count, include the [structured target](../../overdrive-implement/references/test-results.md#record-named-test-results) on the roadmap rule. For other numeric measurements, add `metric` with `operator` (`<`, `<=`, `=`, `>=`, or `>`), numeric `target`, and `unit` to the `implementation-exit` or `quality-gate` rule. For a required final human Quality decision, put `decisionBy` on its Quality rule and match it in `quality.decisionBy` in the approved terms.

Give each Quality rule a stable ID, the task IDs it applies to, and one enforcement point. Use the [ID helper](task-state.md#naming) for new rule IDs. Use all tasks when the rule applies across the roadmap. Present these values in the roadmap source and its interactive review.

| Enforcement point | Use |
|---|---|
| `test-first` | Declare the existing RED evidence or protected-test guardrail for applicable work. A verified expected failure is the evidence for RED. |
| `implementation-exit` | Require a local command that enforces the declared target before candidate review. The command must fail when the target is missed. |
| `quality-gate` | Verify checks that belong at final Quality, such as hosted CI and a designated reviewer's decision. |

During delivery, evaluate each applicable target at its enforcement point. Record the measured value and evidence reference. Follow the accepted failure route for a missed target and the missing-evidence route when the result is unavailable or stale. The final Quality Gate verifies all required check evidence on the exact candidate. [Implementation exit](../../overdrive-implement/references/implementation.md#implementation-exit) · [Quality Gate](delivery.md#quality-gate-and-git-handoff)

## Roadmap Review

Ask the owner to review the roadmap only when the exact frozen revision is ready for its next stage. For delivery, present the promotion that is ready to enter Plan once accepted. Verify the cards, scope, dependencies, gate rules, and endpoint, and apply [priority-based open-decision triage](open-decisions.md). Preserve critical/high blocked cards and their dependent cards while independent ready cards proceed. Medium/low decisions remain visible without a hold. Historical untriaged records keep their prior readiness rules until reclassified through a new revision. Use focused Grillme questions while working through open decisions. For explicitly requested paper-only work, offer review once the exact refined deliverable is complete.

Use [Overdrive Review](../../overdrive-review/SKILL.md#prepare-review-evidence) for the exact revision, including a single-task roadmap. Present the interactive snapshot alongside the roadmap, Mermaid diagram, and both gates. If the snapshot or proof fails, report the blocker and continue refinement before asking for review.

For each rule, declare when it applies, what passes, what evidence is required, who decides, and how to recover when it fails or evidence is unavailable. Recovery routes follow the [stage transition guardrail](task-state.md#stage-transitions). Reference versioned shared repo rules where they supply the details.

Use the structured fields for checks the helpers can verify. Use a named reviewer and a saved candidate-bound check for a required manual or independent review. Specify how that reviewer is chosen, what they inspect, and who decides if they are unavailable. The agent follows the declared failure and missing-evidence routes and records the decision owner. [Gate rules and verification](approval-evidence.md#gate-rule-ownership)

| Gate | What the roadmap declares |
|---|---|
| **Approve** | What each plan must specify, including the intended behavior, scope, required test case and scenario IDs and counts, checks, reviewer, and authorized Git endpoint. The human approves the specific task-plan version. A metric experiment has a baseline, fixed verifier and regression checks, editable scope, and a trial limit. |
| **Quality** | [Quantitative targets, applicable tasks, and enforcement points](#quality-gate-metrics) for acceptance criteria, required checks, findings, review, and [test-first and test-file protections](../../overdrive-implement/references/recipes/test-first.md#test-first-implementation). Declare review depth and independent review where required. Incorporate repository checks and permissions for the agreed Git operation. |

For a material change to system boundaries, shared interfaces, data ownership, deployment topology, or system guarantees, note why the task needs a [system design review](../../overdrive-plan/references/system-design.md#prepare-the-system-design-review). Declare the named Quality test targets the design will reference before Roadmap Review.

When the workspace owner requires a Design decision before plan approval, give its Approve rule a stable `id`, the applicable `tasks` (empty for all), `designApproval: true`, and the named reviewer in `decider`. Present the same rule in the roadmap source and review. All Design rules that apply to one task must name the same reviewer. [Design evidence](approval-evidence.md#roadmap-review-and-approve)

[Record explicit acceptance](approval-evidence.md#roadmap-acceptance) of the exact source and snapshot digests. On feedback, return to research or Grillme and keep the [draft version](task-state.md#draft-and-approved-versions). Record which tasks adopt an accepted amendment. Select ready or in-progress work with verifiable criteria, resolved decisions, and verified prerequisites.
