# Review commands and evidence checks

## Refresh the review page

Send `$overdrive review refresh` to rebuild `.overdrive/review/index.html` in an existing workspace. Agents can also run the CLI directly after recording a checkpoint or new approval, design, Quality, or handoff evidence. The standard checks path is `.overdrive/evidence/workflow/<receipt-name>-checks.json` beside `<receipt-name>.json`. The handoff receipt in the same directory links the exact workflow and checks paths.

```shell
node "<installed-overdrive>/scripts/workspace-review.mjs" refresh --json
```

Replace `<installed-overdrive>` with the absolute path of the package loaded by the active harness. Run from the workspace root or add `--workdir /path/to/workspace`. `--json` returns the generated `path`, the full `warningCount`, and up to ten `warnings`. Open Overview for the full list. Omit `--json` for plain path output. A failed refresh exits nonzero.

The CLI writes the generated review page from existing records. For a gate decision, use the owning evidence recorder before refreshing. Reload an open offline page or local preview to see the update. Keep `.overdrive/review/` out of Git. Publish or archive the independent evidence according to the workspace's existing rules. Share only a sanitized review page if the recorded evidence contains sensitive text.

After updating the installed skill, use [`$overdrive migrate`](../../overdrive-migrate/SKILL.md#upgrade-the-workspace) to update storage rules and rebuild the shared page together.

### Update review records

Use the write commands from their owning workflow stage. Each takes a worktree-relative JSON request and refreshes the shared page after a successful write.

| Command | Input and result |
|---|---|
| `update roadmap STREAM ROUND INPUT.json` | [Roadmap model](roadmap.md#viewer-input). Returns the frozen source and artifact proofs and the exact revision link. |
| `update plan INPUT.json` | [Plan document and draft terms](../../overdrive/references/approval-evidence.md#plan-approval). Returns the workflow path, plan source proof, terms digest, and exact revision link. |
| `update checkpoint TASK INPUT.json` | [Checkpoint and expected prior digest](../../overdrive/references/task-state.md#record-a-checkpoint). Returns the saved checkpoint, digest, and the report path at Handoff and Done. |

Invoke each as `node "<installed-overdrive>/scripts/workspace-review.mjs" update …`. Record human decisions through the owning approval procedure.

For a Roadmap or Plan write, use the returned `href` and proofs in subsequent commands. When `reused` is `true`, the proposed update had no material changes and the response identifies the existing revision. Design, Architecture, and Infrastructure recorders print the reused artifact path. See [Save a changed revision](workspace-review.md#save-a-changed-revision).
