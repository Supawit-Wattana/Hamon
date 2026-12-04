# Research and groom

## Check the request

If the requested outcome is workdir exploration or reading existing documents to gather context, follow [Gather project context](../subskills/overdrive-workspace-setup/SKILL.md#gather-project-context) and finish with the summary. This applies even when the request uses `$overdrive groom`. Use the roadmap workflow for a requested change, scope decision, or gate revision.

For a request to correct the Roadmap view, compare the display with the saved evidence before drafting a revision. Follow [Correct the Roadmap view](../subskills/overdrive-review/references/roadmap.md#correct-the-roadmap-view).

### Paper-only roadmaps

Start new work with a coarse paper-only roadmap. Set `paperOnly: true` in the canonical roadmap and keep its cards `proposed`. Capture each outcome, rough boundary, known dependency, and open decision. Put the cards and proposed gates in the Mermaid diagram, freeze the working snapshot, and pass it to [Overdrive Grind](../subskills/overdrive-grind/SKILL.md). If open questions prevent defining any cards, ask only those questions and stay in Groom until there are cards to refine.

If Grind finds an unresolved decision that affects card readiness, reopen Groom for that decision. Use the findings from Grind to focus research and Grillme on the affected requirement, scope, dependency, or gate rule. Preserve the saved `grind` stage and the working snapshots. After the decision, pass the clarified inputs back to Grind for a new paper-only round. Keep the same version ID across feedback rounds on an unaccepted draft. A new accepted version receives a new ID. [Version rules](task-state.md#draft-and-approved-versions)

For explicitly requested paper-only work, present the exact refined roadmap when the review-only deliverable is complete. For delivery, use the [promotion procedure](grind.md#promote-the-refined-roadmap) before requesting review. Existing accepted delivery roadmaps can continue at Plan under their established approvals.

## Explore the workdir

Before interviewing or drafting, resolve the [workdir](task-state.md#workdir-storage) and follow its repository and navigation instructions. Locate existing context before opening files in depth. Start with `.overdrive/` for prior roadmaps, task records, accepted rules, and decisions. Look for the README, requirements and specs, architecture docs and decision records, package and language manifests, tests, and CI, deployment, and infrastructure configuration relevant to the request.

Complete the read-only [project context pass](../subskills/overdrive-workspace-setup/SKILL.md#gather-project-context) across all workspace context files before asking about ownership. Trace relevant facts to code or configuration when needed. Carry confirmed facts, existing decisions, material conflicts, and source links into the roadmap or task record when it is created. [Context sources](task-state.md#context-sources)

When prior workspace experience can resolve a question, [look up its learning scope](wrap-up.md#reuse-a-lesson) and verify the fit against current evidence.

Route research through [Investigation](investigation.md#read-only-investigation) and reproducible unexplained symptoms through [Code Diagnosis](investigation.md#code-diagnosis).

## Clarify ownership and roles

After the context pass, ask the workspace owner to confirm their role for this work and who owns delivery, open decisions, and any applicable reviews or approvals. Share the assignments and conflicts found in the workspace so the user can confirm or correct them in one exchange. Do this before focused Grillme questions and roadmap drafting.

Record confirmed assignments on the corresponding task cards, open decisions, and gate rules. Leave unclear assignments open and hold affected cards when the missing owner prevents readiness. During Groom recovery from Grind, reuse confirmed assignments and ask about the reopened decision's ownership if it is unclear or has changed.

## Resolve or defer open decisions

Record every open decision explicitly in the roadmap with its question and owner. After researching it, decide whether the affected work can be planned, executed, and verified under clear scope, acceptance criteria, and gate rules while the decision stays open.

- If the decision blocks execution or readiness for the next stage, link every affected card in `decisions[].tasks`. Ask the decision owner for the answer and resolve it before forwarding the affected work.
- If execution can proceed, the decision may be deferred. Keep it visible with `tasks: []` and capture when to revisit it if known.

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
2. Ask the human about decisions with settled prerequisites that need an answer now. Apply the [deferral rule](#resolve-or-defer-open-decisions) to the rest. Give a recommended answer and its tradeoff for each question. Group independent questions when useful. Wait for answers before asking dependent questions.
3. Update the decisions and prerequisites after every answer. Record each decision, its rationale, and the acceptance criteria or tasks it changes. Leave unanswered decisions open. If one prevents a task from being defined or verified, record what would unblock it and continue grooming eligible work.
4. Summarize the outcomes and any remaining open items in the intent or roadmap. Use Roadmap Review to confirm the shared understanding.

## Draft the roadmap

Assign each coarse card a [stable ID](task-state.md#naming) before presenting the roadmap. Group the work by meaningful outcomes so Grind can trace each decomposition back to a card. Put the latest entry first in the [shared roadmap history](task-state.md#roadmap-order).

Record outcome, rough scope, priority, known dependencies, draft criteria, and proposed gates in the [roadmap JSON](../subskills/overdrive-review/references/roadmap.md#viewer-input). Use one roadmap stream for related work. Save a Mermaid flowchart in `mermaid` for task order, dependencies, both gates, declared failure routes, and the Git endpoint. Include it inline when presenting the roadmap and update it when Grind refines the cards. Cite source facts where they support a decision.

### Split tasks that exceed one hour

During Grind or when an approved plan needs a split, estimate active work from planning through the agreed handoff, including implementation, test design and execution, verification, and review preparation. Exclude time spent waiting for reviewers or unattended checks. **Split any task estimated at more than 60 minutes into subtasks.** Keep a cohesive task that fits within 60 minutes together.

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

Ask the owner to review the roadmap only when the exact frozen revision is ready for its next stage. For delivery, present the promotion that is ready to enter Plan once accepted. Verify the cards, scope, dependencies, gate rules, and endpoint, and resolve every open decision that affects card readiness. Use focused Grillme questions while working through open decisions. For explicitly requested paper-only work, offer review once the exact refined deliverable is complete.

Use [Overdrive Review](../subskills/overdrive-review/SKILL.md) for the exact revision, including a single-task roadmap. Present the interactive snapshot alongside the roadmap, Mermaid diagram, and both gates. If the snapshot or proof fails, report the blocker and continue refinement before asking for review.

For each rule, declare when it applies, what passes, what evidence is required, who decides, and how to recover when it fails or evidence is unavailable. Recovery routes follow the [stage transition guardrail](task-state.md#stage-transitions). Reference versioned shared repo rules where they supply the details.

Use the structured fields for checks the helpers can verify. Use a named reviewer and a saved candidate-bound check for a required manual or independent review. Specify how that reviewer is chosen, what they inspect, and who decides if they are unavailable. The agent follows the declared failure and missing-evidence routes and records the decision owner. [Gate rules and verification](workflow-evidence.md#gate-rule-ownership)

| Gate | What the roadmap declares |
|---|---|
| **Approve** | What each plan must specify, including the intended behavior, scope, required test case and scenario IDs and counts, checks, reviewer, and authorized Git endpoint. The human approves the specific task-plan version. A metric experiment has a baseline, fixed verifier and regression checks, editable scope, and a trial limit. |
| **Quality** | [Quantitative targets, applicable tasks, and enforcement points](#quality-gate-metrics) for acceptance criteria, required checks, findings, review, and [test-first and test-file protections](delivery.md#test-first-implementation). Declare review depth and independent review where required. Incorporate repository checks and permissions for the agreed Git operation. |

During grooming, identify changes to system boundaries, shared interfaces, data ownership, deployment topology, or reliability. For a material change, note why the task needs a [system design review](workspace-review.md#prepare-the-system-design-review) and flag open decisions that affect scope or measurable targets. Declare the named Quality test targets the design will reference before Roadmap Review.

When the workspace owner requires a Design decision before plan approval, give its Approve rule a stable `id`, the applicable `tasks` (empty for all), `designApproval: true`, and the named reviewer in `decider`. Present the same rule in the roadmap source and review. All Design rules that apply to one task must name the same reviewer. [Design evidence](workflow-evidence.md#roadmap-review-and-approve)

[Record explicit acceptance](workflow-evidence.md#roadmap-acceptance) of the exact source and snapshot digests. On feedback, return to research or Grillme and keep the [draft version](task-state.md#draft-and-approved-versions). Record which tasks adopt an accepted amendment. Select ready or in-progress work with verifiable criteria, resolved decisions, and verified prerequisites.
