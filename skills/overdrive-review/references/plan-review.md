# Plan Review

This procedure describes legacy task/workflow plans. For milestone plans, use [the milestone approval procedure](../../overdrive/references/milestone-workflow.md#agent-cli) and [Plan → Tasks](../../spin-review/references/workspace-review.md#milestone-roadmaps-and-plans). Both present through Spin Review and retain the [shared authority/evidence boundaries](../../spin/references/guardrails.md).

Save the draft workflow record and compute the [plan and terms digests](../../overdrive/references/approval-evidence.md#plan-approval). Attempt the shared page refresh after each draft update; if it fails, present the verified source and terms directly and report the audit warning. When available, open the Plan tab and verify the draft version and full digests in **Evidence**. Link the exact workflow record in the browser, for example `#plan?revision=.hamon%2Fevidence%2Fworkflow%2FT1-P2.json`.

Start in **Document** for the formatted plan and use **Contents** to jump between sections. **Source** shows the text rendered from the verified plan source. **Compare** formats both saved versions of the same task. Walk the reviewer through the plan, **Scope**, **Gates**, and **Test cases**. Present the exact draft and request the human's decision. If the proof fails, keep Approve open and record the blocker. [Plan approval](../../overdrive/references/approval-evidence.md#plan-approval)

The Plan tab uses the same JSON plan proof as the gate. For older Markdown proofs with section markers, the offline page embeds the proved section. Review plan text, paths, and verifier commands before sharing the generated page.

When **Contents** includes **Design pattern**, check the stated problem, owning component, tradeoff, and planned verification before Approve. Use **Compare** to review changes to the decision with the rest of the saved plan. [Design pattern recipe](../../overdrive-plan/references/recipes/design-patterns.md)
