# Research and groom

Read applicable repo instructions, current behavior, requirements, and relevant evidence. Route research through [Investigation](investigation.md#read-only-investigation). Route a specific unexplained symptom through [Code Diagnosis](investigation.md#code-diagnosis).

## Grillme

Use [the companion loader](companions.md) when an unresolved decision belongs to the human and affects scope, constraints, dependencies, or acceptance criteria. Use this local interview when the native skill is unavailable.

1. List the unsettled decisions and which earlier decisions or facts each depends on. Look up the facts from the repo, docs, or available evidence.
2. Ask the human about decisions with settled prerequisites. Give a recommended answer and its tradeoff for each. Group independent questions when useful. Wait for answers before asking dependent questions.
3. Update the decisions and prerequisites after every answer. Record each decision, its rationale, and the acceptance criteria or tasks it changes. Leave unanswered decisions open. If one prevents a task from being defined or verified, record what would unblock it and continue grooming eligible work.
4. Summarize the outcomes and any remaining open items in the intent or roadmap. Use Roadmap Review to confirm the shared understanding.

## Draft the roadmap

Record the outcome, scope, priority, dependencies, verifiable acceptance criteria, and proposed gate rules. For one task, a short roadmap section in the task record is enough. For coordinated work, reuse the shared roadmap and link the task entries. Include an inline `mermaid` flowchart in the roadmap every time `groom` presents it, including for a single task. Show task order and dependencies, the Approve and Quality gates, and the agreed Git endpoint or proposed endpoint if it is still open. Include any failure routes declared in the roadmap. Reuse and update the diagram in the existing record as the roadmap changes. Cite relevant code or architectural facts in the decision they support.

## Roadmap Review

For every new or revised roadmap presented at Roadmap Review, including a single task, invoke [the Overdrive roadmap review subskill](../subskills/overdrive-roadmap-review/SKILL.md). Use the harness's skill invocation if available or read and apply the linked subskill. Generate the interactive review for the exact version being presented. Present it alongside the roadmap, its inline Mermaid diagram, and both sets of gate rules. If the interactive artifact cannot be generated, surface the blocker and keep Roadmap Review open.

For each rule, declare when it applies, what passes, what evidence is required, who decides, and where work goes when it fails or evidence is unavailable. Reference versioned shared repo rules where they supply the details.

| Gate | What the roadmap declares |
|---|---|
| **Approve** | What each plan must specify, including the intended behavior, scope, tests, required checks, reviewer, and authorized Git endpoint. The human approves the specific task-plan version. A metric experiment has a baseline, fixed verifier and regression checks, editable scope, and a trial limit. |
| **Quality** | How to verify acceptance criteria and required checks against the actual candidate, how findings and review affect the decision, and how to verify the test-first and test-file protection rules in [delivery](delivery.md#test-first-implementation). Declare review depth and independent review where the task or repository calls for it. Incorporate required repository checks and permissions for the agreed Git operation. |

Capture explicit acceptance with the roadmap source digest and the exact HTML artifact digest. [Roadmap evidence procedure](workflow-evidence.md#roadmap-review-and-approve). If the human requests a revision, return to research or the decision interview as appropriate. Select work only when its dependencies are satisfied and its criteria are verifiable. Preserve the approved version when proposing an amendment. Apply an amendment only after the human approves it and record which tasks now use it.
