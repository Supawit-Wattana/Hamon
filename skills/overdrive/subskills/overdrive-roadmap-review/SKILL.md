---
name: overdrive-roadmap-review
description: Use when Overdrive grooming presents a new or revised roadmap for human Roadmap Review.
---

# Overdrive roadmap review

Build an offline interactive snapshot of the roadmap version under review. The human can explore task dependencies, inspect both gate rules, and see decisions that still need an owner’s response.

## Build the interactive snapshot

1. Read [Roadmap Review](../../references/grooming.md#roadmap-review). Use the exact roadmap section or shared roadmap being presented, including its version, dependencies, criteria, and proposed or approved gate rules. Preserve the inline Mermaid diagram in the source record.
2. Project that version into the [viewer input](#viewer-input). Write the JSON in the active workdir’s `.overdrive/scratch/` and keep pending decisions and proposed gate rules faithful to the source. Generate a source proof for the reviewed section and include it in the input. Record the exact HTML digest with acceptance. [Roadmap evidence](../../references/workflow-evidence.md#roadmap-review-and-approve).
3. From the active workdir, use the bundled Node renderer. Resolve the renderer path relative to this `SKILL.md`. Use filesystem-safe segments for the roadmap ID and review version.

   ```shell
   node "<subskill>/scripts/build.mjs" "<scratch>/roadmap.json" ".overdrive/evidence/roadmap-review/<roadmap-id>/<review-version>/index.html"
   ```

4. Verify the build succeeded and the generated file corresponds to the roadmap revision, tasks, gate rules, and open decisions being presented. Link the file in the review message and in the existing roadmap or task record's review metadata, outside any content that is hashed to identify the version. Open it through the host’s local preview when available. Give the generated file link and report any preview limitation. If generation fails, surface the blocker and keep review open.

## Walk the human through the roadmap

Use one short walkthrough in the Roadmap Review message. Lead with the version, intended outcome, and interactive viewer link. On a revision, summarize what changed since the last version the human reviewed.

- **Task sequence.** Point to the few task cards and dependency links that explain what can start, what is blocked, and why. Name the acceptance criterion or prerequisite the reviewer should check.
- **Gate rules.** Direct the reviewer to the Approve and Quality tabs. Call out proposed or changed rules that affect evidence, responsibility, failure routing, or the Git endpoint.
- **Decisions and next action.** Identify open decisions, their owners, and which tasks they unblock. Ask the human to accept the exact roadmap version or request revisions. Name the next action and owner.

Capture decisions and explicit acceptance in the source record. The HTML shows the state at export. When a proposal is revised, keep its earlier artifact and link the new version at a distinct path.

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
