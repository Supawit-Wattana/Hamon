# Roadmap Review

Add the exact roadmap version to the shared [workspace review](../../../references/workspace-review.md). The Roadmap tab shows task dependencies, both gate rules, and decisions that need an owner’s response.

## Build the interactive snapshot

1. Read [Roadmap Review](../../../references/grooming.md#roadmap-review). Use the exact roadmap section or shared roadmap being presented, including its version, dependencies, criteria, and proposed or approved gate rules. Preserve the inline Mermaid diagram in the source record.
2. Project the draft into the [viewer input](#viewer-input) under `.overdrive/scratch/`. Include its [source proof](../../../references/workflow-evidence.md#roadmap-acceptance) and keep decisions and gate rules faithful to the source.
3. From the active workdir, prepare [workspace storage](../../overdrive-workspace-setup/SKILL.md#prepare-storage) and use the bundled builder. Resolve `<review-skill>` to the `overdrive-review` directory. Use a distinct snapshot name for each changed draft presented to the human, such as `R1-draft-1` and `R1-draft-2`. Keep `version: "R1"` in both inputs. [Draft version rules](../../../references/task-state.md#draft-and-approved-versions)

   ```shell
   node "<review-skill>/scripts/build-roadmap.mjs" "<scratch>/roadmap.json" ".overdrive/evidence/roadmap-review/<roadmap-id>/<snapshot-name>/index.html"
   ```

4. Verify the snapshot in `.overdrive/review/index.html#roadmap`. Share the [link to that exact snapshot](../../../references/workspace-review.md) so reviewers can distinguish rounds with the same version ID. Record the frozen evidence path and exact digest in the existing roadmap or task record's review metadata, outside the hashed source content. Open the shared page through the host’s preview when available. If generation fails, surface the blocker and keep review open.

## Walk the human through the roadmap

Use one short walkthrough in the Roadmap Review message. Lead with the version, intended outcome, and interactive viewer link. On a revision, summarize what changed since the last version the human reviewed.

- **Task sequence.** Point to the few task cards and dependency links that explain what can start, what is blocked, and why. Name the acceptance criterion or prerequisite the reviewer should check.
- **Gate rules.** Direct the reviewer to the Approve and Quality tabs. Call out numeric Quality targets and how they will be measured, plus proposed or changed rules that affect evidence, responsibility, failure routing, or the Git endpoint.
- **Decisions and next action.** Identify open decisions, their owners, and which tasks they unblock. Ask the human to accept the exact roadmap version or request revisions. Name the next action and owner.

Capture decisions in the source record and [save explicit acceptance](../../../references/workflow-evidence.md#roadmap-acceptance) before planning. Bind the exact source and artifact digests and keep earlier snapshots in history.

## Viewer input

Provide a JSON object with these required fields. Use plain text for user-visible values and stable IDs for task references.

| Field | Shape |
|---|---|
| `title`, `summary`, `version`, `source` | Roadmap title, outcome, roadmap version ID shared across its draft rounds, and source record path or section |
| `revisionDate` | Recorded ISO date or UTC timestamp. Supply for custom version IDs so the workspace can order accepted revisions within the stream. Standard `R<number>` versions use numeric order. |
| `sourceProof`, `scope` | Include the reviewed source proof and `in` and `out` arrays for approval. Legacy inputs without proof remain unverified previews. |
| `state` | `proposed` or `accepted` as recorded for this version |
| `git` | Object with `endpoint` text and `state` of `proposed` or `agreed` |
| `tasks` | Objects with `id`, `title`, `summary`, `owner`, `priority`, `status`, `dependencies`, and `acceptance` |
| `gates.approve`, `gates.quality` | Rules with `title`, `applies`, `pass`, `evidence`, `decider`, and `onFail`. Each new Quality rule adds an `id`, a `tasks` array (empty for all tasks), and `enforceAt` set to `test-first`, `implementation-exit`, or `quality-gate`. A `test-first` rule requires `guardrail` set to `red-evidence` or `protected-tests`. Add `testTargets` for named test counts and `decisionBy` on final Quality rules requiring a human decision. [Numeric targets](../../../references/grooming.md#quality-gate-metrics) · [Named test targets](../../../references/test-design.md#record-named-test-results) |
| `decisions` | Open decision objects with `title`, `question`, `owner`, relevant task IDs in `tasks`, and optional `recommendation`. Use an empty array if there are no open decisions. |

For a scheduled numeric Quality rule, use `metric: {"operator": "<=", "target": 100, "unit": "ms"}` alongside its readable pass condition. For required Design approval, add `id`, `tasks` (empty for all tasks), and `designApproval: true` to the corresponding Approve rule. Its `decider` names the required Design reviewer. Link each open decision to every task it blocks.

Task `status` is `proposed`, `ready`, `blocked`, `in-progress`, or `done`. `dependencies` lists prerequisite task IDs and `acceptance` lists verifiable criteria. Use an empty dependency list for a task that has none. A blocked or proposed task may have an empty acceptance list while criteria are pending. A proposal whose open decisions prevent any task from being defined can have an empty task list. Include each in-scope prerequisite as a task or record an external prerequisite as an open decision or blocker in the affected task’s summary.

## Worked example

Run the [roadmap history example](../examples/roadmap-history.mjs) with an existing scratch directory. It creates an isolated workspace and prints the link to its Roadmap tab. Resolve `<review-skill>` to the installed `overdrive-review` directory.

```sh
node "<review-skill>/examples/roadmap-history.mjs" .overdrive/scratch
```

1. Select **R10**. The latest draft adds comma escaping to `REPORT-CSV-EXPORT`. In **Gates → Quality**, verify the `4/4` target, verifier, and failure route.
2. Select **Compare** and choose **R9** to see the added scenario. The sample's `roadmap.md` lists `R10`, `R9`, and `R8` in that order. Each frozen snapshot links to the proof for its own source section. [Shared roadmap order](../../../references/task-state.md#roadmap-order)

Example message for the agent to give the reviewer:

> R10 is ready for Roadmap Review. Compared with R9, it adds CSV comma escaping and raises the required suite result to 4/4 scenarios passing. Open R10 and check the Quality rule. Please accept R10 or tell me what to revise. After acceptance, the next action is to plan `REPORT-CSV-EXPORT`.
