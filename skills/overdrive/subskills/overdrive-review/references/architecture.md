# Architecture review

Use the approved plan, exact candidate, and source evidence to guide the reviewer through affected entry points, boundaries, and dependencies in the [workspace review](../../../references/workspace-review.md).

## Prepare the architecture review

1. Reconcile the task record, approved plan, starting inventory, and current candidate. Identify task-owned additions, modifications, and deletions, plus contextual paths. Follow the repository’s navigation instructions and verify important calls, imports, or data flows in source.
2. Write the [map input](#map-input) under `.overdrive/scratch/`. From the active Git worktree, build and verify the candidate-specific artifact. Resolve `<review-skill>` to the `overdrive-review` directory.

   ```shell
   node "<review-skill>/scripts/build-architecture.mjs" "<architecture.json>" ".overdrive/evidence/architecture-review/<task-id>/<candidate>/index.html"
   node "<review-skill>/scripts/build-architecture.mjs" --check ".overdrive/evidence/architecture-review/<task-id>/<candidate>/index.html"
   ```

3. Verify the candidate appears in `.overdrive/review/index.html#architecture`. Save one Architecture review section in the task record with the affected behavior and boundary, Git base, full candidate digest, frozen artifact path, and shared page link. Walk the reviewer through the component and file cards, citing source paths or lines and what to check. Connect test and review evidence to the approved behavior. Give unresolved points an owner and next check.
4. Add a new snapshot and refresh the brief when the candidate or mapped source context changes during delivery. If the map cannot be produced or verified, record the blocker, next action, and owner at the review checkpoint.

## Review the saved candidate

1. Inspect the candidate against the approved plan and the [declared Quality rules](../../../references/delivery.md#quality-gate-and-git-handoff). Use [Bug Finding](../../../references/investigation.md#bug-finding) when reviewing a diff.
2. Run `build-architecture.mjs --check` on the recorded frozen artifact. Use the existing Architecture tab and source evidence to walk through the affected paths. If the snapshot or evidence is missing or stale, identify what the delivery owner needs to refresh.
3. Report the findings, evidence gaps, and next action in chat. Leave the workspace records, artifacts, gate decisions, and Git refs untouched.

## Map input

Supply the worktree-relative workflow receipt. The builder checks the declared changes against the approved scope and hashes the changed files and other graph evidence. Use `qualityDigest` to identify the task candidate and the map digest to verify additional source context. [Candidate evidence](../../../references/workflow-evidence.md#candidate-and-quality)

| Field | Shape |
|---|---|
| `task`, `plan`, `title`, `summary` | Task ID, approved plan reference, heading, and what the reviewer needs to understand |
| `workflow` | Worktree-relative JSON receipt for the approved task. Older inputs can still build maps from their listed paths. |
| `candidateView` | Use `commit` for an immutable review of a delivered or adopted commit. Defaults to `worktree` for a live candidate. |
| `revision` | Optional full Git commit ID with `candidateView: "commit"`. Omit it to build from `HEAD`. The saved snapshot holds the exact commit used by `--check`. |
| `changes` | Task-owned `{path, status}` entries with `added`, `modified`, or `deleted` relative to the saved starting state |
| `nodes` | `{id, kind, title, summary}` with kind `component` or `file`. File nodes also give `path` and the owning `component` ID. |
| `edges` | `{from, to, label, confidence, source}`. Use `confirmed` with a source `path` and positive `line`, or `unverified` when proof is missing. |
| `entryPoints` | Node IDs that start a useful walkthrough |
| `coverage` | Plain-text notes on relevant boundaries, evidence gaps, or omitted paths |

Use repository-relative source paths and stable node IDs. Include surrounding components where they explain the changed paths. A deleted change records absence.
