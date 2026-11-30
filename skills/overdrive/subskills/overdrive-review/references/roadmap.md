# Roadmap Review

Add the exact roadmap version to the shared [workspace review](../../../references/workspace-review.md). The Roadmap tab shows task dependencies, both gate rules, and decisions that need an owner’s response.

## Build the interactive snapshot

1. Read [Roadmap Review](../../../references/grooming.md#roadmap-review). Use the exact roadmap section or shared roadmap being presented, including its version, dependencies, criteria, and proposed or approved gate rules. Preserve the inline Mermaid diagram in the source record.
2. Project that version into the [viewer input](#viewer-input). Write the JSON in the active workdir’s `.overdrive/scratch/` and keep pending decisions and proposed gate rules faithful to the source. Generate a source proof for the reviewed section and include it in the input. Record the exact HTML digest with acceptance. [Roadmap evidence](../../../references/workflow-evidence.md#roadmap-review-and-approve)
3. From the active workdir, prepare [workspace storage](../../overdrive-workspace-setup/SKILL.md#prepare-storage) and use the bundled builder. Resolve `<review-skill>` to the `overdrive-review` directory. Use filesystem-safe segments for the roadmap ID and review version.

   ```shell
   node "<review-skill>/scripts/build-roadmap.mjs" "<scratch>/roadmap.json" ".overdrive/evidence/roadmap-review/<roadmap-id>/<review-version>/index.html"
   ```

4. Verify the requested revision in `.overdrive/review/index.html#roadmap`. Present that page and name the revision reviewers must select. Record the frozen evidence path and exact digest in the existing roadmap or task record's review metadata, outside the hashed source content. Open the shared page through the host’s preview when available. If generation fails, surface the blocker and keep review open.

## Walk the human through the roadmap

Use one short walkthrough in the Roadmap Review message. Lead with the version, intended outcome, and interactive viewer link. On a revision, summarize what changed since the last version the human reviewed.

- **Task sequence.** Point to the few task cards and dependency links that explain what can start, what is blocked, and why. Name the acceptance criterion or prerequisite the reviewer should check.
- **Gate rules.** Direct the reviewer to the Approve and Quality tabs. Call out proposed or changed rules that affect evidence, responsibility, failure routing, or the Git endpoint.
- **Decisions and next action.** Identify open decisions, their owners, and which tasks they unblock. Ask the human to accept the exact roadmap version or request revisions. Name the next action and owner.

Capture decisions and explicit acceptance in the source record. Save each revised proposal at a distinct frozen evidence path and present it in the same Roadmap tab. Keep earlier snapshots available in the revision history.

## Viewer input

Provide a JSON object with these required fields. Use plain text for user-visible values and stable IDs for task references.

| Field | Shape |
|---|---|
| `title`, `summary`, `version`, `source` | Roadmap title, outcome, exact review version, and source record path or section |
| sourceProof, scope | Proof for the reviewed source section and included and excluded scope arrays under in and out. A legacy input without proof remains an unverified preview. |
| `state` | `proposed` or `accepted` as recorded for this version |
| `git` | Object with `endpoint` text and `state` of `proposed` or `agreed` |
| `tasks` | Objects with `id`, `title`, `summary`, `owner`, `priority`, `status`, `dependencies`, and `acceptance` |
| `gates.approve`, `gates.quality` | Rule objects with `title`, `applies`, `pass`, `evidence`, `decider`, and `onFail`. Include referenced rule versions, and include both failure and missing-evidence routes in `onFail` where they differ. |
| `decisions` | Open decision objects with `title`, `question`, `owner`, relevant task IDs in `tasks`, and optional `recommendation`. Use an empty array if there are no open decisions. |

Task `status` is `proposed`, `ready`, `blocked`, `in-progress`, or `done`. `dependencies` lists prerequisite task IDs and `acceptance` lists verifiable criteria. Use an empty dependency list for a task that has none. A blocked or proposed task may have an empty acceptance list while criteria are pending. A proposal whose open decisions prevent any task from being defined can have an empty task list. Include each in-scope prerequisite as a task or record an external prerequisite as an open decision or blocker in the affected task’s summary.
