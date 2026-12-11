# Groom a CSV date-range request

Legacy task example. For new delivery, use the [milestone workflow](../../overdrive/references/milestone-workflow.md).

## Request

```text
$overdrive groom Add an optional inclusive UTC date range to CSV export. Keep the region filter and existing columns. Keep the current export behavior when both dates are omitted. Require my Quality decision before a local commit.
```

## Expected result

The agent reads the existing requirements and export context, then asks you to confirm who owns delivery, open decisions, and review. In this example, Priya owns the date-input decision and the Quality review.

- **Coarse card** `CSV-DATE-RANGE-1F23F664AF9F` adds the date filter to CSV row selection. The CSV schema and reporting time-zone settings are out of scope.
- **Open decision** Ask Priya whether the API accepts UTC calendar dates or timestamps. It affects the boundary cases and card readiness.
- **Proposed gates** Approve the exact plan and its scope, tests, and local commit endpoint before edits. Measure Quality as all agreed CSV scenarios passing on the current candidate, with Priya’s decision before the commit. Grind and Plan make the check and coverage exact.

```mermaid
flowchart LR
    G["Coarse paper-only roadmap"] --> R["Grind and accept exact delivery roadmap"]
    R --> P["Plan"]
    P --> A{"Approve"}
    A -->|Revise| P
    A -->|Pass| T["Test and implement"]
    T --> Q{"Quality"}
    Q -->|Recover| T
    Q -->|Pass| H["Authorized local commit"]
```

The working snapshot is paper-only. Hand it to [Grind](../../overdrive-grind/examples/csv-date-range.md) for refinement. Ask for roadmap acceptance when the exact delivery revision is ready. [Grooming guide](../references/grooming.md)

## Make a quality goal measurable

If the owner adds “keep exports fast,” clarify the workload and what the user needs to happen within the target. For example, on staging with a fixed report fixture, submit 100 exports with up to five concurrent requests. Each export covers up to 10,000 matching rows. Measure elapsed time from submission until a complete CSV is available. An illustrative target is a 95th-percentile time of at most two seconds. Keep region and date selection covered by the existing correctness checks.

Confirm the fixture, workload, target, and verifier with the owner before recording a Quality rule. Grind can then compare synchronous export with a background job against the same time-to-file measurement and document each option’s operational cost. [Quality Gate metrics](../../overdrive/references/roadmap-rules.md#quality-gate-metrics)
