# Research and groom

## Check the request

Apply [command routing](../../overdrive/references/commands.md#resolve-the-request) before starting Groom. Use the roadmap workflow for a requested change, scope decision, or gate revision. Use the [Roadmap view correction route](../../overdrive/references/commands.md#dispatch-the-default-workflow) for a reported display mismatch.

## Explore the workdir

Before interviewing or drafting, resolve the [workdir](../../overdrive/references/task-state.md#workdir-storage) and follow its repository and navigation instructions. Locate existing context before opening files in depth. Start with `.overdrive/` for prior roadmaps, task records, accepted rules, and decisions. Look for the README, requirements and specs, architecture docs and decision records, package and language manifests, tests, and CI, deployment, and infrastructure configuration relevant to the request.

Complete the read-only [project context pass](../../overdrive-workspace-setup/SKILL.md#gather-project-context) across all workspace context files before asking about ownership. Trace relevant facts to code or configuration when needed. Carry confirmed facts, existing decisions, material conflicts, and source links into the roadmap or task record when it is created. [Context sources](../../overdrive/references/task-state.md#context-sources)

When prior workspace experience can resolve a question, [look up its learning scope](../../overdrive/references/wrap-up.md#reuse-a-lesson) and verify the fit against current evidence.

Route research through [Investigation](../../overdrive/references/investigation.md#read-only-investigation) and reproducible unexplained symptoms through [Code Diagnosis](../../overdrive/references/investigation.md#code-diagnosis).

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
