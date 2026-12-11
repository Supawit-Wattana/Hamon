# Implement the CSV date-range card test first

Legacy task example. For new delivery, use the [milestone workflow](../../overdrive/references/milestone-workflow.md).

The exact plan for `CSV-DATE-RANGE-1F23F664AF9F` is approved. The executing worktree, starting inventory, and required guardrail match that plan.

```text
$overdrive run CSV-DATE-RANGE-1F23F664AF9F
```

1. Build the pre-edit **Blueprint** for request validation, region and date selection, and CSV output. Verify its proof before editing.
2. Create the approved test file in the existing Report suite and run it on the baseline. For `CSV-BOUNDS-7F0E9490AB91`, the assertion expects the two boundary rows and finds an extra December 4 row. Record the nonzero result and that assertion for RED. If the run fails during setup, resolve the setup issue and rerun before recording RED.
3. After RED verifies, apply the date bounds in the existing row-selection path. Keep the current RED witness immutable. Supported append-only coverage belongs before RED; a requirement-conflict correction to a witnessed test needs the correction route and a fresh attempt.
4. Run the approved verifier. Record **4/4 named scenarios** on the exact candidate. Verify implementation exit, then freeze the candidate Architecture revision and link it from the checkpoint.

The implementation result is ready for candidate review once the exit check and Architecture proof verify. Priya still owns the required Quality decision before the authorized local commit. [Test-first recipe](../references/recipes/test-first.md) · [Review example](../../overdrive-review/examples/csv-date-range.md)
