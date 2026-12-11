# Research and groom

## Check the request

Apply [command routing](../../overdrive/references/commands.md#resolve-the-request) before starting Groom. Use the roadmap workflow for a requested change, scope decision, or gate revision. Use the [Roadmap view correction route](../../overdrive/references/commands.md#dispatch-the-default-workflow) for a reported display mismatch.

## Explore the workdir

Before interviewing or drafting, resolve the [workdir](../../overdrive/references/task-state.md#workdir-storage) and follow its repository and navigation instructions. Locate existing context before opening files in depth. Start with `.hamon/` for prior roadmaps, task records, accepted rules, and decisions. Look for the README, requirements and specs, architecture docs and decision records, package and language manifests, tests, and CI, deployment, and infrastructure configuration relevant to the request.

Complete the read-only [project context pass](../../spin-workspace-setup/SKILL.md#gather-project-context) across all workspace context files before asking about ownership. Trace relevant facts to code or configuration when needed. Carry confirmed facts, existing decisions, material conflicts, and source links into the roadmap or task record when it is created. [Context sources](../../overdrive/references/task-state.md#context-sources)

When prior workspace experience can resolve a question, [look up its learning scope](../../overdrive/references/wrap-up.md#reuse-a-lesson) and verify the fit against current evidence.

Use [Investigation](../../overdrive/references/investigation.md#read-only-investigation) to establish current behavior and [Grind's software research](../../overdrive-grind/references/recipes/research-gap.md) for a focused gap that affects the roadmap. Route reproducible unexplained symptoms through [Code Diagnosis](../../overdrive/references/investigation.md#code-diagnosis).

## Requirements intake and technical ownership

For new work, take Hamon's feature listing derived from the idea, requirements, and context, together with accepted requirements and direction, as intake. Verify the exact accepted requirements before drafting implementation cards. Reconcile the listed included, deferred, excluded, and unresolved features against that revision's requirements, scope, and decisions. Map included feature behavior to roadmap cards using its existing requirement and criterion IDs; one feature may span several cards and one card may support several features. Preserve the source context and direction that explain the behavior. If the readable listing is absent or stale, derive the view from the verified model and continue eligible work. A new or changed feature intent goes to Hamon through Spin; context-derived proposals remain proposals until accepted. Reuse the named requirement owner and confirmed roles. Ask only for an assignment that is actually missing for the current delivery decision. Research technical feasibility and existing behavior in Overdrive; route a question about intended behavior to Hamon through Spin, preserving the task's saved stage. Do not turn a technical preference into changed requirement intent. Legacy accepted roadmaps remain usable under their existing recorded rules.

## Clarify ownership and roles

After the context pass, reuse confirmed roles from the handoff and workspace. Ask the workspace owner only to resolve missing or conflicting delivery, decision, or review ownership needed for the current work. Share the assignments and conflicts found in the workspace so the user can confirm or correct them in one exchange. Do this before focused Grillme questions and roadmap drafting.

Record confirmed assignments on the corresponding task cards, open decisions, and gate rules. Leave unclear assignments open and hold affected cards when the missing owner prevents readiness. During Groom recovery from Grind, reuse confirmed assignments and ask about the reopened decision's ownership if it is unclear or has changed.

## Resolve or defer open decisions

Apply [priority-based open-decision triage](../../overdrive/references/open-decisions.md). Record the question, owner, affected cards, priority, rationale, immediate need, authorized alternative, and revisit condition. Research before asking the owner. Preserve the exact triage of accepted requirement decisions when mapping them to the roadmap.

- Critical/high decisions may hold dependent work only when an answer is required now and there is no authorized alternative. Include downstream dependencies in the affected scope and record an unblock condition.
- Medium/low decisions remain deferred and nonblocking. Keep their affected card links for traceability; new triaged `tasks` lists do not by themselves create holds.
- Settle or explicitly delegate reversible local technical choices within accepted direction. Requirement intent and proposed changes to accepted terms remain with Hamon and the named owner through Spin.
- Present an exact delivery roadmap with fully specified independent cards `ready` and blocked cards/dependents `blocked`. Its acceptance does not authorize the blocked cards. Preserve historical untriaged record semantics until an authorized new revision reclassifies them.

Send material architecture choices with settled requirements to [Plan's architecture decision procedure](../../overdrive-plan/references/recipes/architecture-decisions.md). Keep changes to roadmap scope or gate rules in Roadmap Review.

For POC work, apply the [evidence and decision boundary](../../overdrive/references/poc.md). Keep future production choices deferred when they do not affect the local question; capture the technical exploration delegated to Overdrive in the roadmap and plan.

## Grillme

Use this interview for human-owned decisions in the six areas below. Cover areas relevant to the request where exploration left a decision open.

| Area | What to settle |
|---|---|
| Requirements and acceptance criteria | Verify the received criteria and coverage. Route changed or ambiguous intended behavior to Hamon through Spin. |
| Framework and programming language | Choices and compatibility constraints within the existing stack. |
| Software architecture and system design | Affected components, contracts, dependencies, system boundaries, data flows, and [system guarantees](#system-guarantees). |
| Deployment method | Target environment, packaging, rollout, and recovery method where relevant. |
| Infrastructure | Required resources, capacity, and operational dependencies. |
| Quality Gate metrics | The [measure, numeric target, and verification method](../../overdrive/references/roadmap-rules.md#quality-gate-metrics) for each applicable rule. |

Route other grooming decisions through the relevant roadmap or plan review. For [Grind](../../overdrive-grind/SKILL.md), apply these interview steps to the scoped open decisions after research and follow their assigned owners.

1. List unsettled decisions and the earlier decisions or facts each depends on. Use the context found in the workdir before asking.
2. Ask the human about decisions with settled prerequisites that need an answer now. Apply the [deferral rule](#resolve-or-defer-open-decisions) to the rest. Give a recommended answer and its tradeoff for each question. Group independent questions when useful. Wait for answers before asking dependent questions.
3. Update the decisions and prerequisites after every answer. Record each decision, its rationale, and the acceptance criteria or tasks it changes. Leave unanswered decisions open. If one prevents a task from being defined or verified, record what would unblock it and continue grooming eligible work.
4. Summarize the outcomes and any remaining open items in the intent or roadmap. Use Roadmap Review to confirm the shared understanding.

### System guarantees

Ask what the system must guarantee where the answer could change scope, design, or verification. Consider expected workload and growth, latency, availability and recovery, data consistency and freshness, access and data protection, and how failures will be observed. Use a requirement, known baseline, or labeled estimate to ground the discussion. Record agreed guarantees in scope and acceptance criteria, any measurable commitments in the [Quality rules](../../overdrive/references/roadmap-rules.md#quality-gate-metrics), and unresolved choices with their owners under the [deferral rule](#resolve-or-defer-open-decisions).

For a quality attribute that could change the design, describe a concrete scenario. Name the trigger, affected operation, operating conditions, expected response, and a response measure when the outcome needs a numeric target. Ask the owner to prioritize competing goals when the tradeoff affects scope or readiness. Agree on the target and verifier through the existing Quality rule before using them as a gate. [CSV quality scenario](../examples/csv-date-range.md#make-a-quality-goal-measurable) · [SEI Quality Attribute Workshops](https://www.sei.cmu.edu/library/quality-attribute-workshop-collection/)
