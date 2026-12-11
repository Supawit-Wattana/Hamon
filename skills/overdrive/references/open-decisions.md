# Open decisions: priority and flow

Analyze each new open decision before assigning a hold. Assess its impact on the current local delivery or POC, urgency, dependencies, and reversibility. Check existing requirements, accepted decisions, workspace facts, and relevant research first. Record a short rationale rather than treating every unanswered question as blocking.

Use the [shared authority and hold boundaries](../../spin/references/guardrails.md#scoped-holds). Reuse decisions already supplied for the same terms; prioritization cannot waive an independently required approval, result or standing project policy.

| Priority | Current-action meaning | Effect |
|---|---|---|
| critical | Proceeding would violate required authority or an accepted constraint, or create severe irreversible consequences | May hold dependent actions |
| high | A required next behavior cannot be implemented or verified correctly without the answer | May hold dependent actions |
| medium | A useful improvement or choice that can wait without invalidating current work | Deferred; no workflow hold |
| low | Optional refinement, presentation, or a future concern | Deferred; no workflow hold |

A decision blocks only when its priority is critical/high, its answer is required for the next action, and no authorized alternative permits that action. High priority alone is insufficient. Future production hosting can be deferred during an agreed local POC. Overdrive may choose a reversible local approach within accepted direction and approved exploration authority.

## Record the analysis

Put this `triage` object on every newly authored requirements decision, roadmap decision, and Spin request. Preserve the named owner and affected requirement/task links even when the decision is deferred.

```json
{
  "priority": "medium",
  "rationale": "Optional label wording has limited current impact, is easy to reverse, and does not affect the accepted behavior or its checks.",
  "requiredNow": false,
  "authorizedAlternative": true,
  "revisit": "After the user's local manual feedback"
}
```

Priority must be `critical`, `high`, `medium`, or `low`. Rationale and revisit condition are nonempty text; both flags are booleans. For requirements decisions and Spin requests, set their existing `blocking` field to the derived result: critical/high AND requiredNow AND NOT authorizedAlternative. Inconsistent records are rejected. A roadmap may omit the outer `blocking` field; its hold is derived from triage. Intake preserves the accepted requirement decision's exact triage in its roadmap mapping.

The revisit condition can identify a boundary, new evidence, or owner answer. State the affected action, next owner/action, and unblock condition for a real hold. A whole-delivery hold needs a demonstrated shared dependency across all remaining eligible delivery work. Continue independent authorized work, clarification, and bounded research.

## Workflow ownership

- Hamon owns unresolved requirement intent and proposed changes to accepted requirements or direction. Preserve these as separate situations: clarify existing intent, or prepare an accepted replacement revision.
- Overdrive owns delegated technical choices and applicable roadmap/plan reviews. Ask the human only for a decision their authority is needed to make now.
- Spin records the exact question, response, and incorporation. Medium/low requests stay visible without creating a checkpoint hold. It cannot grant acceptance or waive approval.

Defer an optional or unsettled feature explicitly rather than inventing its behavior. Required approvals, accepted constraints, verifiable acceptance criteria, tests, and candidate-bound results remain enforced independently of triage. They cannot be bypassed by a low priority label, an assumed answer, or a claimed alternative outside authorization. Audit gaps remain nonblocking diagnostics.

## Roadmaps and checkpoints

For triaged decisions, `decisions[].tasks` means affected work, not an automatic hold. Refine every coarse card, retaining its decision links. A critical/high blocking decision holds its cards and downstream dependents. Promote those cards to `blocked`; promote independent, fully specified cards to `ready`. Preserve scope, criteria, gates, decision triage, and endpoint in the exact delivery revision. Delivery acceptance requires eligible independent work; acceptance of a roadmap does not resolve a decision or authorize its blocked cards.

At Grind, pause only a checkpoint whose card or dependencies require the blocking answer. Keep its saved stage and use Groom recovery for the applicable owner decision. Medium/low questions do not create pauses. Follow normal owner-bound resolution and adoption before clearing an existing hold. One resolved exchange never clears another. Cancellation alone does not settle a blocking requirement question.

## Existing evidence

Historical records without triage keep their existing verification and direct-task hold behavior; newly introduced transitive decision holds apply only to triaged decisions. Do not silently assign them a lower priority or rewrite frozen bytes. Reclassify them through the ordinary requirements, roadmap, plan, or Spin revision/recovery process, preserving actual authority and independent holds. Legacy roadmap promotion still requires its previously declared readiness decisions to be settled. New authoring uses explicit triage and scoped holds.

An invalid or contradictory Spin triage record stays unverified and preserves a conservative hold on its known affected work. A false outer `blocking` flag cannot conceal a critical/high required-now decision. This validation issue never creates an unrelated global hold.
