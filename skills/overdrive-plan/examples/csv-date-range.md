# Plan the approved CSV date-range card

Legacy task example. For new delivery, use the [milestone workflow](../../overdrive/references/milestone-workflow.md).

Priya has accepted the exact delivery roadmap. The scope is CSV row selection by active region and optional inclusive UTC calendar dates. Existing columns and reporting time-zone settings stay as approved.

```text
$overdrive plan CSV-DATE-RANGE-1F23F664AF9F
```

Use the repository's Report suite and its existing fixtures. In this example, the new file is `tests/reports/csv-date-range.test.mjs`, run with `node --test tests/reports/csv-date-range.test.mjs`.

| Scenario | Expected result |
|---|---|
| `CSV-BOUNDS-7F0E9490AB91` | For December 1–3, 2026, include records at December 1 00:00 UTC and December 3 23:59:59 UTC. Exclude records at December 4 00:00 UTC. |
| `CSV-REGION-C2F59A398AC6` | Exclude a different region's row inside that range. |
| `CSV-OMITTED-31D32C0D27C0` | With both dates omitted, return the existing region-only result. |
| `CSV-INVALID-5E3FCF3278EB` | Reject an end date earlier than the start through the approved validation response. |

The named target is **4/4 scenarios**. Record the expected RED assertion for the boundary behavior, the starting inventory, scoped paths, the local verifier, Priya's Quality decision, and the local commit endpoint in the exact Plan revision. Open **Plan → Evidence** and check the plan and terms digests.

Stop at Approve. Once Priya approves the exact terms and authorizes execution, [Implement](../../overdrive-implement/examples/csv-date-range.md) starts with the Blueprint. [Test design](../references/test-design.md) · [Plan Review](../../overdrive-review/references/plan-review.md)

## Review the filter ownership decision

If the accepted scope includes preview and export selecting the same rows, record the choice in the frozen Design before Plan approval.

| Field | Example |
| --- | --- |
| Choice | Share normalized region and UTC date filters across preview and export. |
| Rationale and tradeoff | Sharing keeps row selection in one place and couples both callers to the same filter contract. Separate filters would require parity checks to detect drift. |
| Components and verification | Link the shared filter and its callers to System Design checks for exact boundaries, omitted dates, and preview/export parity. Reuse the planned test IDs in their Design traces. |
| Revisit | Reconsider when the owner approves different selection rules or the agreed verifier misses its performance target. |

Bind the exact Design artifact in Plan. Open **Design → Decisions** or the affected component. The Blueprint carries the shared-filter constraint into delivery. [Architecture decision procedure](../references/recipes/architecture-decisions.md)

## Choose a design pattern

For the variant with approved preview/export parity, suppose Grind finds a report query builder that already owns the region predicate. Record a **Design pattern** section in the Plan document:

- **Choice and owner.** Extend the report query builder with the normalized UTC date range. Both callers use that query builder and handle their own responses.
- **Reason and tradeoff.** One implementation keeps the selection rules aligned. A future behavior change in the shared filter needs verification for both callers.
- **Verification.** Link the approved boundary, region, and omitted-date checks. Verify preview/export parity with an approved integration scenario. In the Blueprint, identify the query builder and both callers.
- **Revisit.** Consider Strategy if the owner approves a second selection policy behind the same contract.

Review the section in **Plan → Document** and check the resulting candidate against those tests. [Design pattern recipe](../references/recipes/design-patterns.md)
