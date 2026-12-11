# Split tasks that exceed one hour

This recipe preserves legacy task roadmaps. For a new milestone roadmap, use [milestone delivery](../../overdrive/references/milestone-workflow.md): the hour bound applies to children inside the milestone plan, and a valid bounded split retains its approval.

During Grind or when an approved plan needs a split, estimate active work from planning through the agreed handoff, including implementation, test design and execution, verification, and review preparation. Exclude time spent waiting for reviewers or unattended checks. **Split any task estimated at more than 60 minutes into subtasks.** Keep a cohesive task that fits within 60 minutes together.

1. Use an Autoresearch-inspired loop. Propose a split by verifiable outcome or necessary prerequisite. Check the proposed subtasks against repo evidence, the same 60-minute budget, and the original acceptance criteria. Use a bounded read-only investigation if an unknown dominates the estimate. Revise the split until each subtask fits and the set still covers the requirement.
2. Use [Grillme](../../overdrive-groom/references/grooming.md#grillme) for unresolved human decisions about the split, such as what can ship separately or which tradeoff is acceptable. Ask prerequisite questions first. If no viable split is established, keep the affected work blocked and bring the options to Roadmap Review.
3. Record each subtask as a roadmap task with its own estimate, scope, acceptance criteria, and dependencies. Link each to the original requirement. Put the estimates in the task summaries, show the dependency order in Mermaid and Roadmap Review, and apply the normal plan and gates to each subtask.
