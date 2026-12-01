# Overdrive task state

## Workdir storage

Use the active Git worktree root, or the selected project directory before Git exists. Store durable evidence under `.overdrive/evidence/` and keep one task record at `.overdrive/tasks/<task-id>.md` with a stable filename-safe ID. Reuse existing records at their saved paths. Keep the Mermaid diagram in the roadmap section. Use `.overdrive/roadmap.md` when several tasks share a new roadmap.

Use `.overdrive/scratch/` for temporary inputs and commands, with separate subdirectories for concurrent tasks. Run repo commands from the appropriate workdir. Keep scratch, active `.overdrive/guardrail.json`, and the generated [review page](workspace-review.md) out of commits. Preserve frozen snapshots, workflow receipts, and their evidence links under `.overdrive/evidence/`.

## Naming

- **Task IDs.** Assign an ID during grooming or when adopting a task that has none. Reuse an existing Overdrive ID or a filename-safe project issue ID such as `PAY-42`. Use ASCII letters, digits, periods, underscores, and hyphens, starting with a letter or digit. Keep external references in the task record.
- **Convert a title when there is no usable ID.** Choose a short phrase that identifies the outcome. Uppercase ASCII letters, replace each run of other characters with `-`, and trim leading and trailing hyphens. For a title in another script, use a short romanized phrase. For example, “Report CSV export” becomes `REPORT-CSV-EXPORT`. Check the roadmap and stored task IDs case-insensitively. For a distinct task with the same ID, append the first unused suffix starting at `-2`. Keep the chosen ID and spelling stable across title edits, resumes, and migrations.
- **Records and artifacts.** Use the exact task ID in `<task-id>.md` and task-specific snapshot paths. Use a shared basename such as `REPORT-CSV-EXPORT` for its workflow receipt and the matching `-checks.json` and `-handoff.json` receipts. When the project has no version scheme, start at `R1` for a roadmap and `P1` for a task plan. Increment the respective number for each revision. Give revised approvals distinct receipt basenames, for example `REPORT-CSV-EXPORT-P2`, and keep prior evidence at its saved paths. [Evidence layout](workflow-evidence.md) · [Snapshot paths](workspace-review.md)
- **Repository changes.** Follow the project's naming conventions for source files, symbols, tests, and Git refs. Use nearby code as a guide when conventions are implicit. Include planned renames and affected paths in the approved scope.

## Roadmap order

In `.overdrive/roadmap.md`, put the newest roadmap entry or revision directly below the document heading. Sort standard `R<number>` revision IDs by descending number, for example `R10`, `R9`, `R8`. For custom IDs, order by the recorded revision date, newest first. Within each revision, keep tasks in dependency order. The roadmap governs delivery once its exact version has been accepted.

Keep each revision in its own marked section. When reordering history, move approved sections with markers and contents intact, then recheck their [source proofs](workflow-evidence.md#roadmap-review-and-approve). When an older approval covers the whole file, keep that source intact and link it from a new versioned roadmap. Supply a recorded [revision date](../subskills/overdrive-review/references/roadmap.md#viewer-input) for custom IDs in the viewer.

## Record a checkpoint

At a gate, stage change, pause, or handoff, update the task record and its [structured checkpoint](workspace-review.md#task-checkpoints). Preserve the exact accepted roadmap and plan versions. Use [workflow evidence](workflow-evidence.md) to bind those versions to the starting inventory, candidate, and Quality checks. Keep the receipt with the task's evidence.

Record the intent, governing roadmap and plan, approval references, stage, status, worktree or branch, and candidate. Link consequential test results, reviews, findings, decisions, or experiments. On pause, record the blocker and unblock condition. Include the next action and owner, and the final Git reference at handoff. Refer to shared rules and proofs by path. Preserve relevant uncommitted changes and keep new evidence concise.

Record when the human closes or supersedes a task. New requests and actionable Git or CI findings can enter grooming while other authorized work continues. Keep proposed decisions labeled until approved. Save lasting design decisions in the repo's established docs and standing instructions in its reviewed agent guidance. Link to sensitive evidence or use sanitized excerpts.

For material issues or unplanned rework, run the [recurrence check](investigation.md#recurring-issues-and-rework) at the next gate, state change, pause, or handoff. Report pending patterns and link the acknowledgment from the task record. Read-only commands can inspect recorded patterns.

For an enabled [guardrail hook](guardrail-hook.md), keep active state aligned with the approved roadmap, plan, and failing-test evidence. Use covered structured editing tools. Apply the same protections across all tools during delivery and review.
