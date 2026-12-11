# CSV date-range requirements

Send as an agent message:

```text
$hamon develop Let customers export a selected date range. Preserve CSV columns and omitted-date behavior. Keep the existing tech stack. First delivery runs on my local machine for manual testing; a later deployment target is undecided. I own requirement decisions. Prepare requirements and direction before any implementation roadmap.
```

Expect workspace facts, a feature listing derived from the idea, requirements, and context, structured requirements and direction, and focused questions about unresolved date semantics. UTC versus customer-local dates is an owner decision when existing evidence does not settle it. The draft includes Tech stack and Deployment sections: the existing stack is confirmed direction, and first delivery is local manual testing, and a later deployment target remains an owned decision until settled or explicitly delegated. Inspect the unaccepted revision and its named criteria. After accepting the exact revision, request handoff; Overdrive will prepare the implementation roadmap and its applicable approvals.

An illustrative discovery list is:

| Feature | Origin | Scope and intended behavior |
|---|---|---|
| Date-range export | User idea and date-range requirements | Proposed: export the selected range; unresolved boundary semantics stay an owned decision |
| Preserve CSV columns | Explicit preservation requirements, checked against current behavior | Proposed preservation requirement: keep the existing column contract |
| Preserve omitted-date behavior | Explicit preservation requirements, checked against current behavior | Proposed preservation requirement: retain the existing export behavior when dates are omitted |

In the actual output, link each included feature to the generated requirement and acceptance IDs. Record the workspace sources used to establish existing behavior. After exact revision acceptance, pass this list with the requirements and direction through Spin; Overdrive maps its included behavior to roadmap cards and criteria. Local execution remains deployment direction.
