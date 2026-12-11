# Review commands and evidence checks

See [Review commands and evidence checks](../../overdrive-review/references/review-cli.md#review-commands-and-evidence-checks).

## Refresh the review page

See [Refresh the review page](../../overdrive-review/references/review-cli.md#refresh-the-review-page).

### Update review records

See [Update review records](../../overdrive-review/references/review-cli.md#update-review-records).

### Review UI guardrails

The shared Review page is an audit projection of the cited sources and results. Keep it useful and current, but a missing or stale page, incomplete presentation, or failed automatic refresh must not block valid acceptance, approval, implementation, Quality, or handoff. CLI results report `auditWarnings`; a saved record remains saved when its automatic audit refresh fails.

Current requirement bindings, explicit owner decisions, required checks, applicable architecture contracts, findings and candidate consistency remain action citations/results and are verified independently. Frozen artifacts directly referenced by an approval remain cited sources; their file format does not make them audit-only. See [Evidence roles](evidence-roles.md).

An explicit `review refresh` request reports failure if that requested rendering action cannot complete. Report the audit limitation and continue separately authorized delivery rather than creating a repair prerequisite.
