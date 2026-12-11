# Roadmap Review

Ask the owner for Roadmap Review only when the frozen revision is exact and ready for the next stage. Use the shared [workspace review](workspace-review.md) to show task dependencies, both gate rules, and evidence. Coarse and unresolved versions remain working snapshots. Ask focused questions for decisions that affect readiness.

## Build the interactive snapshot

1. Read [Roadmap Review](../../overdrive/references/roadmap-rules.md#roadmap-review). Prepare the exact [roadmap JSON](#viewer-input) in scratch, with its version, dependencies, criteria, gate rules, and Mermaid diagram.
2. From the active workdir, [prepare storage](../../spin-workspace-setup/SKILL.md#prepare-storage) and publish the input. Keep the stream and `version` stable for an unaccepted draft. Use a distinct round such as `draft-1` and `draft-2` for each changed snapshot. [Draft version rules](../../overdrive/references/task-state.md#draft-and-approved-versions)

   ```shell
   node "<installed-overdrive>/scripts/workspace-review.mjs" update roadmap REPORTS draft-1 .hamon/scratch/roadmap.json
   ```

3. Verify the returned source and artifact proofs and open `href`. Use the artifact proof in the working checkpoint or the exact acceptance procedure. Share the exact snapshot link so reviewers can distinguish rounds with the same version ID. If generation fails, surface the blocker and keep review open.

## Walk the human through the roadmap

Use one short walkthrough in the Roadmap Review message. Lead with the version, intended outcome, and interactive viewer link. On a revision, summarize what changed since the last version the human reviewed.

- **Task sequence.** Point to the few task cards and dependency links that explain what can start, what is blocked, and why. Name the acceptance criterion or prerequisite the reviewer should check.
- **Gate rules.** Open **Gates** in the inspector to review Approve and Quality. Call out numeric Quality targets and how they will be measured, plus proposed or changed rules that affect evidence, responsibility, failure routing, or the Git endpoint.
- **Decisions and next action.** Identify open decisions, their owners, and which tasks they unblock. Ask the human to accept the exact roadmap version or request revisions. Name the next action and owner.

Capture changes through a new draft round and [save explicit acceptance](../../overdrive/references/approval-evidence.md#roadmap-acceptance) before planning. Bind the exact source and artifact digests and keep earlier snapshots in history.

## Correct the Roadmap view

Before making a correction, identify the exact roadmap version and review round. Compare the reported problem with the proved roadmap section, its frozen snapshot, and the saved acceptance when applicable.

- **Display or refresh issue.** When the saved evidence is correct, limit the correction to the generated view. [Refresh and reload the shared page](review-cli.md#refresh-the-review-page), then open the same revision and check the affected details against its evidence. If the mismatch persists, diagnose the renderer and route any needed code change through the owning repository workflow. Preserve the roadmap source, revision ID, frozen snapshot, approvals, task bindings, and checkpoints.
- **Roadmap content issue.** When the source needs a correction, prepare the corrected JSON and align its Mermaid diagram. Keep the version ID for a pending draft and publish a new review round. For an accepted roadmap, preserve the accepted evidence and use a new revision ID. Open the exact new snapshot before presenting the correction for acceptance. [Draft and approved versions](../../overdrive/references/task-state.md#draft-and-approved-versions) · [Roadmap acceptance](../../overdrive/references/approval-evidence.md#roadmap-acceptance)
- **Missing or unverifiable evidence.** Keep the affected item unverified. Report the evidence gap and its owner, and recover the matching proof or return to Roadmap Review for a new decision.

In a standalone read-only review, report the mismatch, the affected revision, and the next action and owner.

## Viewer input

Supply one JSON object. The CLI saves the canonical `roadmap.json` beside its frozen `index.html` and binds both digests. Legacy sources with a fenced `overdrive-roadmap` block remain readable at their exact saved paths.

| Field | Shape |
|---|---|
| `title`, `summary`, `version` | Roadmap title, outcome, and revision ID shared across its draft rounds |
| `revisionDate` | Recorded ISO date or UTC timestamp. Supply for custom version IDs so the workspace can order accepted revisions within the stream. Standard revisions use numeric order from their `R<number>` prefix. |
| `scope` | `in` and `out` arrays of plain text |
| `mermaid` | Mermaid flowchart source for dependencies, gates, failure routes, and the Git endpoint |
| `state` | `proposed` for CLI drafts. The saved owner decision establishes acceptance. |
| `paperOnly` | Optional boolean. `true` holds delivery even if the revision has a recorded acceptance. |
| `refinement` | On a paper-only refinement, `from` is the frozen prior paper-only snapshot proof and `cards` maps `{from, tasks}` from every coarse card to its delivery card IDs. Each settled delivery card includes `estimateMinutes` and verifiable acceptance criteria. |
| `promotes` | On a delivery revision, the frozen snapshot proof of the exact refined paper-only roadmap. Carry forward its cards, scope, gate rules, decisions, and endpoint. [Promotion](../../overdrive-grind/references/recipes/refine-roadmap.md#promote-the-refined-roadmap) |
| `git` | Object with `endpoint` text and `state` of `proposed` or `agreed` |
| `tasks` | Objects with `id`, `title`, `summary`, `owner`, `priority`, `status`, `dependencies`, and `acceptance` |
| `gates.approve`, `gates.quality` | Rules with `title`, `applies`, `pass`, `evidence`, `decider`, and `onFail`. Each new Quality rule adds an `id`, a `tasks` array (empty for all tasks), and `enforceAt` set to `test-first`, `implementation-exit`, or `quality-gate`. A `test-first` rule requires `guardrail` set to `red-evidence` or `protected-tests`. Add `testTargets` for named test counts and `decisionBy` on final Quality rules requiring a human decision. [Numeric targets](../../overdrive/references/roadmap-rules.md#quality-gate-metrics) · [Named test targets](../../overdrive-implement/references/test-results.md#record-named-test-results) |
| `decisions` | Open decision objects with `title`, `question`, `owner`, relevant task IDs in `tasks`, and optional `recommendation`. Use an empty array if there are no open decisions. |

For a scheduled numeric Quality rule, use `metric: {"operator": "<=", "target": 100, "unit": "ms"}` alongside its readable pass condition. For required Design approval, add `id`, `tasks` (empty for all tasks), and `designApproval: true` to the corresponding Approve rule. Its `decider` names the required Design reviewer. Link each open decision to every task it blocks.

Task `status` is `proposed`, `ready`, `blocked`, `in-progress`, or `done`. `dependencies` lists prerequisite task IDs and `acceptance` lists verifiable criteria. Use an empty dependency list for a task that has none. A blocked or proposed task may have an empty acceptance list while criteria are pending. A proposal whose open decisions prevent any task from being defined can have an empty task list. Include each in-scope prerequisite as a task or record an external prerequisite as an open decision or blocker in the affected task’s summary.

## Worked example

Use the [roadmap history walkthrough](../examples/roadmap-history.md) to generate the demo and compare two saved revisions.

## Requirements handoff

New handoff-based roadmaps use schemaVersion 1 and bind the exact Hamon revision and acceptance proofs in `requirements`. `requirementScope` declares included criterion IDs, excluded IDs with reasons, and direction IDs. Each task's `requirementLinks` maps requirement, criterion, and relevant direction IDs. Every included criterion and declared direction needs coverage; mandatory constraints cannot disappear. Keep blocking Hamon decisions open on their affected cards. Refinement and promotion preserve the exact binding; accepting another requirement revision does not retarget an existing roadmap. Historical versionless roadmaps retain their original rules and cannot carry the new fields.
