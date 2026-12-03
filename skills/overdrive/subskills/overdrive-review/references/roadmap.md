# Roadmap Review

Ask the owner for Roadmap Review only when the frozen revision is exact and ready for the next stage. Use the shared [workspace review](../../../references/workspace-review.md) to show task dependencies, both gate rules, and evidence. Coarse and unresolved versions remain working snapshots. Ask focused questions for decisions that affect readiness.

## Build the interactive snapshot

1. Read [Roadmap Review](../../../references/grooming.md#roadmap-review). Use the exact roadmap section or shared roadmap being presented, including its version, dependencies, criteria, and proposed or approved gate rules. Preserve the inline Mermaid diagram in the source record.
2. Put the [canonical model](#viewer-input) inside the proved roadmap section. Save a scratch JSON object with only `sourceProof` from the [proof helper](../../../references/workflow-evidence.md#roadmap-acceptance). The builder reads the model from that source and derives the viewer's layout and source links.
3. From the active workdir, prepare [workspace storage](../../overdrive-workspace-setup/SKILL.md#prepare-storage) and use the bundled builder. Resolve `<review-skill>` to the `overdrive-review` directory. Use a distinct snapshot name for each changed draft presented to the human, such as `R1-draft-1` and `R1-draft-2`. Keep `version: "R1"` in both inputs. [Draft version rules](../../../references/task-state.md#draft-and-approved-versions)

   ```shell
   node "<review-skill>/scripts/build-roadmap.mjs" "<scratch>/roadmap.json" ".overdrive/evidence/roadmap-review/<roadmap-id>/<snapshot-name>/index.html"
   ```

4. Verify the snapshot in `.overdrive/review/index.html#roadmap`. Share the [link to that exact snapshot](../../../references/workspace-review.md) so reviewers can distinguish rounds with the same version ID. Record the frozen evidence path and exact digest in the existing roadmap or task record's review metadata, outside the hashed source content. Open the shared page through the host’s preview when available. If generation fails, surface the blocker and keep review open.

## Walk the human through the roadmap

Use one short walkthrough in the Roadmap Review message. Lead with the version, intended outcome, and interactive viewer link. On a revision, summarize what changed since the last version the human reviewed.

- **Task sequence.** Point to the few task cards and dependency links that explain what can start, what is blocked, and why. Name the acceptance criterion or prerequisite the reviewer should check.
- **Gate rules.** Open **Gates** in the inspector to review Approve and Quality. Call out numeric Quality targets and how they will be measured, plus proposed or changed rules that affect evidence, responsibility, failure routing, or the Git endpoint.
- **Decisions and next action.** Identify open decisions, their owners, and which tasks they unblock. Ask the human to accept the exact roadmap version or request revisions. Name the next action and owner.

Capture decisions in the source record and [save explicit acceptance](../../../references/workflow-evidence.md#roadmap-acceptance) before planning. Bind the exact source and artifact digests and keep earlier snapshots in history.

## Correct the Roadmap view

Before making a correction, identify the exact roadmap version and review round. Compare the reported problem with the proved roadmap section, its frozen snapshot, and the saved acceptance when applicable.

- **Display or refresh issue.** When the saved evidence is correct, limit the correction to the generated view. [Refresh and reload the shared page](../../../references/workspace-review.md#refresh-the-review-page), then open the same revision and check the affected details against its evidence. If the mismatch persists, diagnose the renderer and route any needed code change through the owning repository workflow. Preserve the roadmap source, revision ID, frozen snapshot, approvals, task bindings, and checkpoints.
- **Roadmap content issue.** When the source needs a correction, update the canonical roadmap block and align the surrounding Markdown and Mermaid. Keep the version ID for a pending draft and save a new review round. For an accepted roadmap, preserve the accepted version and its evidence and propose a new revision. Build and refresh the exact snapshot before presenting the correction for acceptance. [Draft and approved versions](../../../references/task-state.md#draft-and-approved-versions) · [Roadmap acceptance](../../../references/workflow-evidence.md#roadmap-acceptance)
- **Missing or unverifiable evidence.** Keep the affected item unverified. Report the evidence gap and its owner, and recover the matching proof or return to Roadmap Review for a new decision.

In a standalone read-only review, report the mismatch, the affected revision, and the next action and owner.

## Viewer input

Put one JSON object in a fenced `overdrive-roadmap` block in the marked roadmap section. Author the task criteria, decisions, and gate rules in that block. Use the surrounding Markdown for the outcome, rationale, and Mermaid diagram. For new acceptance, the frozen viewer model must match the block. Older accepted artifacts stay at their saved paths.

| Field | Shape |
|---|---|
| `title`, `summary`, `version` | Roadmap title, outcome, and revision ID shared across its draft rounds |
| `revisionDate` | Recorded ISO date or UTC timestamp. Supply for custom version IDs so the workspace can order accepted revisions within the stream. Standard revisions use numeric order from their `R<number>` prefix. |
| `scope` | `in` and `out` arrays of plain text. The scratch `sourceProof` wraps the canonical model's Markdown and section markers. |
| `state` | `proposed` or `accepted` as recorded for this version |
| `paperOnly` | Optional boolean. `true` holds delivery even if the revision has a recorded acceptance. |
| `refinement` | On a paper-only refinement, `from` is the frozen prior paper-only snapshot proof and `cards` maps `{from, tasks}` from every coarse card to its delivery card IDs. Each settled delivery card includes `estimateMinutes` and verifiable acceptance criteria. |
| `promotes` | On a delivery revision, the frozen snapshot proof of the exact refined paper-only roadmap. Carry forward its cards, scope, gate rules, decisions, and endpoint. [Promotion](../../../references/grind.md#promote-the-refined-roadmap) |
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

1. Select **R10-48DB4AC7E8D1**. The latest draft adds comma escaping to `REPORT-CSV-EXPORT-A3AAACA5B556`. In **Gates → Quality**, verify the `4/4` target, verifier, and failure route.
2. Select **Compare** and choose **R9-6984B1A767B1**. Select the edited CSV task to compare its acceptance criteria and open **Evidence → Revision field changes** for the Quality target change. The sample's roadmap lists revisions in descending numeric prefix order. Each frozen snapshot links to the proof for its own source section. [Shared roadmap order](../../../references/task-state.md#roadmap-order)

Example message for the agent to give the reviewer:

> R10-48DB4AC7E8D1 is ready for Roadmap Review. It adds CSV comma escaping and raises the required suite result to 4/4 scenarios passing. Open that revision and check the Quality rule. Please accept the revision or tell me what to revise. After acceptance, the next action is to plan `REPORT-CSV-EXPORT-A3AAACA5B556`.
