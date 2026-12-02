# Research and groom

## Check the request

If the requested outcome is workdir exploration or reading existing documents to gather context, follow [Gather project context](../subskills/overdrive-workspace-setup/SKILL.md#gather-project-context) and finish with the summary. This applies even when the request uses `$overdrive groom`. Use the roadmap workflow for a requested change, scope decision, or gate revision.

For a request to correct the Roadmap view, compare the display with the saved evidence before drafting a revision. Follow [Correct the Roadmap view](../subskills/overdrive-review/references/roadmap.md#correct-the-roadmap-view).

### Paper-only roadmaps

Set `paperOnly: true` in the canonical roadmap. Keep its delivery tasks `proposed`, present the exact snapshot, and stop at Roadmap Review. A recorded acceptance preserves that version as reviewed paper-only work.

When the owner authorizes delivery, remove `paperOnly` from the delivery draft. Apply the [version rules](task-state.md#draft-and-approved-versions) and accept the exact delivery revision at [Roadmap Review](#roadmap-review). Freeze resolved scope, acceptance criteria, and gate rules. Mark tasks in the agreed delivery sequence `ready` once their own criteria and decisions are settled. Keep their dependencies in the roadmap. The live queue and Approve verify prerequisite handoffs before those tasks advance. A task left `proposed` still needs a roadmap decision.

## Explore the workdir

Before interviewing or drafting, resolve the [workdir](task-state.md#workdir-storage) and follow its repository and navigation instructions. Locate existing context before opening files in depth. Start with `.overdrive/` for prior roadmaps, task records, accepted rules, and decisions. Look for the README, requirements and specs, architecture docs and decision records, package and language manifests, tests, and CI, deployment, and infrastructure configuration relevant to the request.

Read only relevant sections and trace them to code or configuration when needed. Capture confirmed facts, existing decisions, and unresolved questions in the roadmap or task record. Carry the task-specific links and material conflicts into the task record when it is created. [Context sources](task-state.md#context-sources)

Route research through [Investigation](investigation.md#read-only-investigation) and reproducible unexplained symptoms through [Code Diagnosis](investigation.md#code-diagnosis).

## Grillme

Use this interview for human-owned decisions in the six areas below. Cover areas relevant to the request where exploration left a decision open.

| Area | What to settle |
|---|---|
| Requirements and acceptance criteria | Desired behavior, boundaries, constraints, and concrete acceptance scenarios. |
| Framework and programming language | Choices and compatibility constraints within the existing stack. |
| Software architecture and system design | Affected components, contracts, dependencies, system boundaries, data flows, and design decisions. |
| Deployment method | Target environment, packaging, rollout, and recovery method where relevant. |
| Infrastructure | Required resources, capacity, and operational dependencies. |
| Quality Gate metrics | The [measure, numeric target, and verification method](#quality-gate-metrics) for each applicable rule. |

Route other grooming decisions through the relevant roadmap or plan review. For [grind](grind.md), apply these interview steps to the scoped open decisions after research and follow their assigned owners.

1. List unsettled decisions and the earlier decisions or facts each depends on. Use the context found in the workdir before asking.
2. Ask the human about decisions with settled prerequisites. Give a recommended answer and its tradeoff for each. Group independent questions when useful. Wait for answers before asking dependent questions.
3. Update the decisions and prerequisites after every answer. Record each decision, its rationale, and the acceptance criteria or tasks it changes. Leave unanswered decisions open. If one prevents a task from being defined or verified, record what would unblock it and continue grooming eligible work.
4. Summarize the outcomes and any remaining open items in the intent or roadmap. Use Roadmap Review to confirm the shared understanding.

## Draft the roadmap

[Size the delivery tasks](#split-tasks-that-exceed-one-hour), then assign each a [stable ID](task-state.md#naming) before presenting the roadmap. Put the latest entry first in the [shared roadmap history](task-state.md#roadmap-order).

Record outcome, scope, priority, dependencies, verifiable acceptance criteria, and proposed gates. Use the task record for one task or the shared roadmap for coordinated work, with task links. Every presentation includes an inline `mermaid` flowchart for task order, dependencies, both gates, declared failure routes, and the proposed or agreed Git endpoint. Update the existing diagram as the roadmap changes. Cite source facts where they support a decision.

### Split tasks that exceed one hour

Estimate active work from planning through the agreed handoff, including implementation, test design and execution, verification, and review preparation. Exclude time spent waiting for reviewers or unattended checks. **Split any task estimated at more than 60 minutes into subtasks.** Keep a cohesive task that fits within 60 minutes together.

1. Use an Autoresearch-inspired loop. Propose a split by verifiable outcome or necessary prerequisite. Check the proposed subtasks against repo evidence, the same 60-minute budget, and the original acceptance criteria. Use a bounded read-only investigation if an unknown dominates the estimate. Revise the split until each subtask fits and the set still covers the requirement.
2. Use [Grillme](#grillme) for unresolved human decisions about the split, such as what can ship separately or which tradeoff is acceptable. Ask prerequisite questions first. If no viable split is established, keep the affected work blocked and bring the options to Roadmap Review.
3. Record each subtask as a roadmap task with its own estimate, scope, acceptance criteria, and dependencies. Link each to the original requirement. Put the estimates in the task summaries, show the dependency order in Mermaid and Roadmap Review, and apply the normal plan and gates to each subtask.

## Quality Gate metrics

Tie each applicable Quality target to a requirement, criterion, or mandatory check. Specify a reproducible metric, unit or denominator, numeric comparison or range, verifier, and conditions. Include the baseline for changes or regressions, the decider, and the routes for failure and missing evidence.

Use targets supported by the requirements, repo policy, or observed baseline. For example, require `4/4 approved CSV scenarios passing` with the named test suite as evidence. Express a required human review as `1/1 approvals from the designated reviewer` and retain the named decision and candidate proof. Put an unsettled target or measurement method in the roadmap's open decisions and keep the affected task blocked until it is verifiable.

For functional coverage, identify the rules, user journeys, and failure outcomes the task needs to prove. If the detailed list belongs in the task plan, declare a target such as `100% of the required scenario IDs in the approved plan passing` and name the verification method. If Roadmap Review fixes a numeric count, derive it from an enumerated list. Complete the [exact test design and counts](test-design.md#freeze-the-denominators-before-approve) before plan approval.

For a named test count, include the [structured target](test-design.md#record-named-test-results) on the roadmap rule. For other numeric measurements, add `metric` with `operator` (`<`, `<=`, `=`, `>=`, or `>`), numeric `target`, and `unit` to the `implementation-exit` or `quality-gate` rule. For a required final human Quality decision, put `decisionBy` on its Quality rule and match it in `quality.decisionBy` in the approved terms.

Give each Quality rule a stable ID, the task IDs it applies to, and one enforcement point. Use all tasks when the rule applies across the roadmap. Present these values in the roadmap source and its interactive review.

| Enforcement point | Use |
|---|---|
| `test-first` | Declare the existing RED evidence or protected-test guardrail for applicable work. A verified expected failure is the evidence for RED. |
| `implementation-exit` | Require a local command that enforces the declared target before candidate review. The command must fail when the target is missed. |
| `quality-gate` | Verify checks that belong at final Quality, such as hosted CI and a designated reviewer's decision. |

During delivery, evaluate each applicable target at its enforcement point. Record the measured value and evidence reference. Follow the accepted failure route for a missed target and the missing-evidence route when the result is unavailable or stale. The final Quality Gate verifies all required check evidence on the exact candidate. [Implementation exit](delivery.md#implementation-exit) · [Quality Gate](delivery.md#quality-gate-and-git-handoff)

## Roadmap Review

For every presented draft, including a single task, use [Overdrive Review](../subskills/overdrive-review/SKILL.md) in grooming mode. Invoke it through the harness or read its procedure. Present the exact interactive snapshot alongside the roadmap, Mermaid diagram, and both gates. If the snapshot cannot be built, report the blocker and keep review open.

For each rule, declare when it applies, what passes, what evidence is required, who decides, and where work goes when it fails or evidence is unavailable. Reference versioned shared repo rules where they supply the details.

Use the structured fields for checks the helpers can verify. Use a named reviewer and a saved candidate-bound check for a required manual or independent review. Specify how that reviewer is chosen, what they inspect, and who decides if they are unavailable. The agent follows the declared failure and missing-evidence routes and records the decision owner. [Gate rules and verification](workflow-evidence.md#gate-rule-ownership)

| Gate | What the roadmap declares |
|---|---|
| **Approve** | What each plan must specify, including the intended behavior, scope, required test case and scenario IDs and counts, checks, reviewer, and authorized Git endpoint. The human approves the specific task-plan version. A metric experiment has a baseline, fixed verifier and regression checks, editable scope, and a trial limit. |
| **Quality** | [Quantitative targets, applicable tasks, and enforcement points](#quality-gate-metrics) for acceptance criteria, required checks, findings, review, and [test-first and test-file protections](delivery.md#test-first-implementation). Declare review depth and independent review where required. Incorporate repository checks and permissions for the agreed Git operation. |

During grooming, identify changes to system boundaries, shared interfaces, data ownership, deployment topology, or reliability. For a material change, note why the task needs a [system design review](workspace-review.md#prepare-the-system-design-review) and flag open decisions that affect scope or measurable targets. Declare the named Quality test targets the design will reference before Roadmap Review.

When the workspace owner requires a Design decision before plan approval, give its Approve rule a stable `id`, the applicable `tasks` (empty for all), `designApproval: true`, and the named reviewer in `decider`. Present the same rule in the roadmap source and review. All Design rules that apply to one task must name the same reviewer. [Design evidence](workflow-evidence.md#roadmap-review-and-approve)

[Record explicit acceptance](workflow-evidence.md#roadmap-acceptance) of the exact source and snapshot digests. On feedback, return to research or Grillme and keep the [draft version](task-state.md#draft-and-approved-versions). Record which tasks adopt an accepted amendment. Select ready or in-progress work with verifiable criteria, resolved decisions, and verified prerequisites.
