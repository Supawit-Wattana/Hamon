# Review commands and evidence checks

## Refresh the review page

Send `$spin review refresh` (or the existing `$overdrive review refresh` alias) to rebuild the selected workspace's review page. Use the returned path: `.hamon/review/index.html` for layout 4, or `.overdrive/review/index.html` for compatible legacy-only storage. Agents can also run the CLI directly after recording a checkpoint or new approval, design, Quality, or handoff evidence. The legacy task checks path is `.hamon/evidence/workflow/<receipt-name>-checks.json` beside `<receipt-name>.json`, resolved against the selected root. The handoff receipt in the same directory links the exact workflow and checks paths. New milestones use [their typed checks and handoffs](../../overdrive/references/milestone-workflow.md#agent-cli).

```shell
node "<installed-overdrive>/scripts/workspace-review.mjs" refresh --json
```

Replace `<installed-overdrive>` with the absolute path of the package loaded by the active harness. Run from the workspace root or add `--workdir /path/to/workspace`. `--json` returns the generated `path`, the full `warningCount`, and up to ten `warnings`. Open Overview for the full list. Omit `--json` for plain path output. A failed refresh exits nonzero.

The CLI writes the generated review page from existing records. For a gate decision, use the owning evidence recorder before refreshing. Reload an open offline page or local preview to see the update. Keep the selected root's `review/` directory out of Git. Publish or archive the independent evidence according to the workspace's existing rules. Share only a sanitized review page if the recorded evidence contains sensitive text. A failed automatic refresh does not invalidate a valid canonical save; report a specifically requested refresh's own failure and share verified records directly.

Updating the installed bundle does not require moving compatible legacy storage. Request [`$spin migrate`](../../spin-migrate/SKILL.md#upgrade-the-workspace) only for an explicit layout/storage migration. Refreshing the page does not authorize that move.

### Update review records

Use the write commands from their owning workflow stage. Each takes a worktree-relative JSON request and attempts an audit refresh after a successful write. The commands below retain legacy task/workflow meanings; use the [milestone command forms](../../overdrive/references/milestone-workflow.md#agent-cli) for milestone plans and checkpoints.

| Command | Input and result |
|---|---|
| `update roadmap STREAM ROUND INPUT.json` | [Roadmap model](roadmap.md#viewer-input). Returns the frozen source and artifact proofs and the exact revision link. |
| `update plan INPUT.json` | [Plan document and draft terms](../../overdrive/references/approval-evidence.md#plan-approval). Returns the workflow path, plan source proof, terms digest, and exact revision link. |
| `update checkpoint TASK INPUT.json` | [Checkpoint and expected prior digest](../../overdrive/references/task-state.md#record-a-checkpoint). Returns the saved checkpoint, digest, and the report path at Handoff and Done. |

Invoke each as `node "<installed-overdrive>/scripts/workspace-review.mjs" update …`. Record human decisions through the owning approval procedure.

For a Roadmap or Plan write, use the returned `href` and proofs in subsequent commands. When `reused` is `true`, the proposed update had no material changes and the response identifies the existing revision. Design, Architecture, and Infrastructure recorders print the reused artifact path. See [Save a changed revision](workspace-review.md#save-a-changed-revision).
