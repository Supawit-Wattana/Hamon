# Audit the saved CSV candidate

Legacy task example. For new delivery, use the [milestone workflow](../../overdrive/references/milestone-workflow.md).

The workspace has a candidate Architecture revision and approved plan for `CSV-DATE-RANGE-1F23F664AF9F`.

```text
$overdrive review CSV-DATE-RANGE-1F23F664AF9F
```

1. Open **Traceability** and select the roadmap, task, and plan linked to the candidate. Verify the requirement for inclusive UTC calendar dates and preservation of region filtering. Follow the Design link to the validation and row-selection contract.
2. Open the candidate's **Architecture → Changed files**. Inspect the date-boundary calculation and its test. Use the saved test-case list and result receipt to check the four approved scenarios against the candidate digest.
3. If the result receipt matches an earlier digest, report the check as stale. The delivery owner reruns the approved command against the current candidate. The audit leaves the saved workflow state in place.

An example audit report is “The code and test trace to the approved UTC end boundary. The 4/4 result belongs to the earlier candidate. The delivery owner needs to rerun the Report suite against the current candidate before Priya can decide Quality.”

Use `$overdrive review refresh` separately when the generated page is stale. It rebuilds the page from saved evidence. [Review modes](../SKILL.md) · [Delivery trace](../references/workspace-review.md#trace-a-task-from-requirements-to-delivery)
