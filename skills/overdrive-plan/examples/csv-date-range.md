# Plan the approved CSV date-range card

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
