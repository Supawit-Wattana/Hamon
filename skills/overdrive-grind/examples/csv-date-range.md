# Refine the CSV date-range roadmap

Legacy task example. For new delivery, use the [milestone workflow](../../overdrive/references/milestone-workflow.md).

The worktree has one frozen paper-only card, `CSV-DATE-RANGE-1F23F664AF9F`. Priya owns the open decision about date-input precision.

```text
$overdrive grind --save
```

| Outcome | What the agent saves or reports |
|---|---|
| Research finds that the API contract can support UTC calendar dates, but the choice changes expected boundaries. | Link the evidence and affected card. Keep the checkpoint at `grind / paused`, with `recovery.stage: "groom"` and Priya responsible for confirming the input precision. |
| Priya chooses UTC calendar dates and confirms both boundary days are included. | Record the hold resolution and freeze a new paper-only round. Map the coarse card to itself after sharpening its scope and criteria. Use the existing card ID because the outcome is the same. |
| The one card can be completed in 45 active minutes through verification and handoff. | Keep it together. Require 100% of the approved scenario IDs to pass in the Report suite at implementation exit. Keep Priya's Quality decision before the local commit. |
| Every card is mapped and the exact delivery revision is ready. | Present the frozen delivery revision, including its refinement proof, and ask Priya to accept that revision. |

For example, the clarified criteria cover both UTC boundary days, region filtering, omitted dates, and reversed ranges. The saved checkpoint can enter Plan after the exact delivery roadmap acceptance verifies. [Refinement and promotion](../references/recipes/refine-roadmap.md#promote-the-refined-roadmap) · [Plan example](../../overdrive-plan/examples/csv-date-range.md)

## Research the query boundary

With the UTC calendar-date requirement accepted, send:

```text
$overdrive grind For CSV-DATE-RANGE-1F23F664AF9F, trace the parser, query, and tests. Recommend how to include the entire UTC end date and give the cases that would verify it.
```

Expect links to the parser, filter, existing tests, and any version-matched upstream documentation needed to establish feasibility. A proposed implementation is to include records at or after the start date's UTC midnight and before midnight following the end date. That avoids choosing a last instant based on storage precision. Proposed checks cover a same-day export, the exact start midnight, a record late on the end date, and the following midnight. The exact start is included and the following midnight is excluded. Retain the accepted region and omitted-date behavior in the test plan.

If the governing requirement leaves UTC versus customer-local dates open, record the owner decision and its effect on the boundaries. Once settled, hand the evidence and proposed checks to Plan. Add `--save` when you want the findings in the [Grind handoff](../references/grind-handoff.md#save-the-handoff). [Software development research](../references/recipes/research-gap.md)
