# Architecture review

Use the approved plan, exact candidate, and source evidence to guide the reviewer through affected entry points, boundaries, and dependencies in the [workspace review](workspace-review.md).

## Build the implementation map

Use this mode only at the [implementation checkpoint](../../overdrive-implement/references/implementation.md#implementation-map). Start with the approved task and follow the repo’s navigation instructions. Trace the affected entry points, boundaries, files, and relevant tests or configuration. For work that has yet to be built, map the approved components and their intended interactions as a blueprint.

Write a JSON input under `.hamon/scratch/` with `task`, `plan`, `workflow`, `title`, `summary`, `nodes`, `edges`, `entryPoints`, and `coverage` from the [map input table](#map-input). Include at least one walkthrough entry point. Use `planned: true` on a file node for a path that is absent and in the approved scope. Mark links to planned files or proposed components as `unverified`. Cite source lines for confirmed relationships and note unresolved boundaries in `coverage`. When the plan binds a Design revision, map the relevant code cards to its System Design nodes.

~~~sh
node "<review-skill>/scripts/build-architecture.mjs" --implementation ".hamon/scratch/T1-implementation-map.json"
node "<review-skill>/scripts/build-architecture.mjs" --check "<frozen-map-path-from-build>"
~~~

The builder verifies approval, binds the map to the approved terms and starting files, and prints its frozen path. For schema 3 and later, verify and save its [whole-file proof](../../overdrive-implement/references/implementation-evidence.md#save-architecture-evidence) before the first task edit. Open its **Blueprint** revision and link it in the task. Keep this starting snapshot when implementation changes.

## Prepare the architecture review

1. Reconcile the task record, approved plan, starting inventory, and current candidate. For live delivery, verify [implementation exit](../../overdrive-implement/references/implementation-evidence.md#verify-implementation-exit) for that candidate before preparing its review. Identify task-owned additions, modifications, and deletions, plus contextual paths. Follow the repository’s navigation instructions and verify important calls, imports, or data flows in source.
2. Write the [map input](#map-input) under `.hamon/scratch/`. From the active Git worktree, build and verify the candidate-specific artifact. Resolve `<review-skill>` to the `overdrive-review` directory.

   ```shell
   node "<review-skill>/scripts/build-architecture.mjs" "<architecture.json>" ".hamon/evidence/architecture-review/<task-id>/<candidate>/index.html"
   node "<review-skill>/scripts/build-architecture.mjs" --check ".hamon/evidence/architecture-review/<task-id>/<candidate>/index.html"
   ```

3. Save and verify the [candidate proof](../../overdrive-implement/references/implementation-evidence.md#save-architecture-evidence). Link the full candidate digest and frozen artifact from the task record. Attempt the generated Review refresh and link its Architecture tab only when available. A missing or stale shared page is an audit warning; continue the review using the frozen artifact and cited sources. Walk the reviewer through the affected boundaries and relevant source, tests, and checks. Use **Traceability** on representative cards to review the bound Design, roadmap criteria, and approved path scope. Give unresolved points an owner and next check.
4. Add a new snapshot and refresh the brief when the candidate or mapped source context changes during delivery. If the map cannot be produced or verified, record the blocker, next action, and owner at the review checkpoint.

## Review the saved candidate

1. Run [Bug Finding](bug-finding.md#bug-finding) on the candidate against the approved plan and [declared Quality rules](../../overdrive/references/delivery.md#quality-gate-and-git-handoff).
2. Run `build-architecture.mjs --check` on the recorded frozen artifact. Use the existing Architecture tab and source evidence to walk through the affected paths. If the snapshot or evidence is missing or stale, identify what the delivery owner needs to refresh.
3. Report the findings, evidence gaps, and next action in chat. Leave the workspace records, artifacts, gate decisions, and Git refs untouched.

When the approved Plan records a [design pattern](../../overdrive-plan/references/recipes/design-patterns.md) or [quality scenario](../../overdrive-groom/references/grooming.md#system-guarantees), trace the criterion through the approved decision and owning component to the check result for the exact candidate. Confirm the agreed workload or failure conditions for a quality target. Surface any unverified assumption that could affect the review outcome and use the roadmap's declared gate rules.

## Map input

Supply the worktree-relative workflow receipt. The builder checks the declared changes against the approved scope and hashes the changed files and other graph evidence. Use `qualityDigest` to identify the task candidate and the map digest to verify additional source context. [Candidate evidence](../../overdrive/references/quality-evidence.md#candidate-and-quality)

| Field | Shape |
|---|---|
| `task`, `plan`, `title`, `summary` | Task ID, approved plan reference, heading, and what the reviewer needs to understand |
| `workflow` | Worktree-relative JSON receipt for the approved task. Older inputs can still build maps from their listed paths. |
| `candidateView` | Use `commit` for an immutable review of a delivered or adopted commit. Defaults to `worktree` for a live candidate. |
| `revision` | Optional full Git commit ID with `candidateView: "commit"`. Omit it to build from `HEAD`. The saved snapshot holds the exact commit used by `--check`. |
| `changes` | Task-owned `{path, status}` entries with `added`, `modified`, or `deleted` relative to the saved starting state |
| `nodes` | `{id, kind, title, summary}` with kind `component` or `file`. Files also give `path` and the owning `component` ID. Optional `designNodes` lists System Design node IDs from the exact Design revision bound to the plan. Files inherit their owner's mappings when the field is absent. Use an empty list to leave a contextual file unmapped. |
| `edges` | `{from, to, label, confidence, source}`. Use `confirmed` with a source `path` and positive `line`, or `unverified` when proof is missing. |
| `entryPoints` | Node IDs that start a useful walkthrough |
| `coverage` | Plain-text notes on relevant boundaries, evidence gaps, or omitted paths |

Use repository-relative source paths and stable node IDs. Include surrounding components where they explain the changed paths. A deleted change records absence.

Use the Design revision already bound to the approved workflow receipt. The builder verifies the mapped node IDs and freezes the Design proof with the Blueprint or candidate. If the task has no bound Design or a code-to-design relationship is uncertain, leave that mapping open and explain the gap in `coverage`. Apply the existing plan amendment rules if the governing design changes.
