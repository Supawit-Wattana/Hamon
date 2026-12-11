# Choose a software design pattern

**Use when** a code-structure choice affects multiple callers, variation in behavior, or an important boundary within an approved task.

**Inputs.** Read the governing criterion, owning code, existing conventions, and relevant [Grind research](../../../overdrive-grind/references/recipes/research-gap.md).

## Procedure

1. State what varies, what must stay consistent, and where the problem appears. Trace the affected callers and name the behavior the structure must protect.
2. Follow the [implementation choice order](../../../overdrive-implement/references/recipes/test-first.md#choose-the-implementation). Start with the repository's existing owner for the behavior. Use a routine extension when it satisfies the criterion. Compare another viable structure when the tradeoff could change the outcome. Count the added indirection, coordination, or maintenance another structure would require.
3. For a choice the reviewer needs to understand, add a short **Design pattern** section to the existing Plan document. Record the selected structure and owning component, the reason and tradeoff, the behavior to verify and its planned check, and a revisit condition when one matters. Carry the relevant constraint into Blueprint coverage. Use [Record an architecture decision](architecture-decisions.md) when the choice materially changes a shared contract, system boundary, data ownership, deployment, or an agreed guarantee.

Use three questions to make the choice verifiable:

- **Who owns the rule?** Identify the component that can change it in one place and the callers that depend on it. [Parnas on information hiding](https://doi.org/10.1145/361598.361623)
- **What does the interface promise?** State the behavior callers can rely on, including relevant inputs, outputs, errors, and invariants. Keep changeable implementation details behind the interface. [Liskov and Wing on behavioral contracts](https://doi.org/10.1145/197320.197383)
- **Which check would catch a broken promise?** Link the relevant acceptance criterion to a planned check that exercises the contract where callers use it.

Consider a pattern when its problem is present in the approved work.

| Observed problem | Candidate and when it fits |
| --- | --- |
| Several callers must apply the same rule. | Extend a shared function, query builder, or domain policy at the existing owner. |
| One operation has distinct approved behaviors behind a common contract. | Consider Strategy when the behaviors need independent implementations or runtime selection. |
| An external or legacy interface needs translation. | Consider an Adapter at that boundary. Keep translation and error mapping close to the external interface. |
| Valid transitions or effects depend on the current state. | Start with explicit transition rules. Consider State when several states have substantial behavior to encapsulate. |

## Verify

Tie verification to the approved behavior, such as caller parity, correct boundary translation, or permitted state transitions. Put the relevant check in the existing [test design](../test-design.md). Use structural checks, such as dependency direction, when the approved plan defines them as constraints.

## Stop

Present the choice in the existing [Plan Review](../../../overdrive-review/references/plan-review.md#plan-review) when it affects the terms submitted to Approve. During delivery, capture a reversible choice within approved terms in Blueprint coverage or the task evidence. If delivery evidence calls for a change to approved terms, keep the saved stage and [route the amendment](../../../overdrive/references/commands.md#route-amendments).
