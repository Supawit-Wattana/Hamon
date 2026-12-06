# Review commands and evidence checks

See [Review commands and evidence checks](../../overdrive-review/references/review-cli.md#review-commands-and-evidence-checks).

## Refresh the review page

See [Refresh the review page](../../overdrive-review/references/review-cli.md#refresh-the-review-page).

### Update review records

See [Update review records](../../overdrive-review/references/review-cli.md#update-review-records).

### Review UI guardrails

Run the [refresh helper](../../overdrive-review/references/review-cli.md#refresh-the-review-page) and share the exact tab and revision before requesting a decision. The helpers verify the published evidence. The designated human still makes the decision through the owning gate.

| Boundary | Evidence required in the shared page |
|---|---|
| New Roadmap acceptance | The exact frozen Roadmap round and artifact digest. |
| New Design decision | The exact frozen Design revision and artifact digest. |
| Schema 5 Approve, activation, and implementation exit | The exact Plan text and terms, accepted Roadmap, any Design revision bound to the plan, and the Blueprint once recorded. The edit hook uses the same approval check. |
| Schema 5 pre-commit and Quality | The exact candidate Architecture revision and current checkpoint. Save the candidate digest, checks path, findings, and any decision, then refresh after those inputs change. Pass the checkpoint's checks path or the default sibling receipt to the gate. |

If a gate reports a missing or stale view, refresh and reopen the revision it names. Saved historical handoffs and older workflow receipts remain verifiable through their original evidence.
