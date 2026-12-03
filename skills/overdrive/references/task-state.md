# Overdrive task state

## Workdir storage

Use the active Git worktree root, or the selected project directory before Git exists. Store durable evidence under `.overdrive/evidence/` and keep one task record at `.overdrive/tasks/<task-id>.md` with a stable filename-safe ID. Reuse existing records at their saved paths. Keep the Mermaid diagram in the roadmap section. Use `.overdrive/roadmap.md` when several tasks share a new roadmap.

Use `.overdrive/scratch/` for temporary inputs and commands, with separate subdirectories for concurrent tasks. Run repo commands from the appropriate workdir. Keep scratch, active `.overdrive/guardrail.json`, and the generated [review page](workspace-review.md) out of commits. Preserve frozen snapshots, workflow receipts, and their evidence links under `.overdrive/evidence/`.

## Naming

- **Short SHA-256 suffix.** For each ID newly assigned by Overdrive, append `-` and the first 12 uppercase hexadecimal characters of a SHA-256 digest. Hash a stable creation key, such as the parent ID and revision number or an existing source reference. Use a fresh UUID as the key when there is no stable source. Check the full ID for case-insensitive collisions within its scope. If another record uses it, choose a distinct creation key and recompute the suffix. Preserve the assigned spelling across edits, draft rounds, resumes, and migrations. Preserve existing Overdrive IDs and identifiers supplied by external systems.
- **Task IDs.** Assign an ID during grooming or when adopting a task that has none. Use a filename-safe source ID such as `PAY-42` or a short outcome phrase as the prefix. Uppercase ASCII letters, replace each run of other characters with `-`, and trim leading and trailing hyphens. For a title in another script, use a short romanized phrase. For example, `REPORT-CSV-EXPORT-A3AAACA5B556` uses `REPORT-CSV-EXPORT` as the prefix and `report-csv-export` as the creation key. Keep external references in the task record.
- **Records and artifacts.** Use the exact task ID in `<task-id>.md` and task-specific snapshot paths. Use a shared basename for the workflow receipt and its matching `-checks.json` and `-handoff.json` receipts. Use the task ID for the initial plan and `<TASK-ID>-<PLAN-ID>` for an amendment. Keep earlier receipts at their saved paths. [Evidence layout](workflow-evidence.md) · [Snapshot paths](workspace-review.md)
- **Repository changes.** Follow the project's naming conventions for source files, symbols, tests, and Git refs. Use nearby code as a guide when conventions are implicit. Include planned renames and affected paths in the approved scope.

## Draft and approved versions

Start with roadmap prefix `R1` and plan prefix `P1`, each with its SHA-256 suffix, unless the project has a version scheme. While a version awaits approval, incorporate feedback in the same draft section and keep its full version ID. Refresh the source and review proofs for the updated content and ask for approval of that exact draft.

Advance the version ID only when proposing a change to a previously approved version. For example, preserve approved `R1` and `P1`, then draft `R2` and `P2` in separate marked sections when each needs an amendment. Further feedback updates the pending draft under its existing ID. Apply it only after the human accepts its exact evidence. Keep earlier approved text and proofs intact. When a task adopts an accepted roadmap amendment, bind the checkpoint to its roadmap acceptance proof. If it needs a new plan, pause at Approve and preserve its earlier plan receipt until the new plan is approved. [Approval evidence](workflow-evidence.md#roadmap-review-and-approve)

## Roadmap order

In `.overdrive/roadmap.md`, put the newest roadmap entry or revision directly below the document heading. Sort standard revisions by the numeric `R<number>` prefix, including legacy revisions without a suffix. For custom IDs, order by the recorded revision date, newest first. Within each revision, keep tasks in dependency order. The roadmap governs delivery once its exact version has been accepted.

Keep each revision in its own marked section. When reordering history, move approved sections with markers and contents intact, then recheck their [source proofs](workflow-evidence.md#roadmap-review-and-approve). When an older approval covers the whole file, keep that source intact and link it from a new versioned roadmap. Supply a recorded [revision date](../subskills/overdrive-review/references/roadmap.md#viewer-input) for custom IDs in the viewer.

## Context sources

When creating, planning, or adopting a task, keep one `## Context sources` section in `.overdrive/tasks/<TASK-ID>.md` outside the marked roadmap and plan sections. Link the smallest set of authoritative sources the next agent needs. Use links relative to the task file for local documents and include a section anchor when useful. Summarize the task-relevant requirement, constraint, or decision in one line per source. For a material open question or unavailable source, record what is unknown and who can resolve it. Keep sensitive details in their source.

For example, a task record could include these entries.

```markdown
## Context sources

- Export must include every matching row. [Export requirements](../../docs/reports.md#csv-export)
- Open — Is the staging fixture representative? Data Platform owns confirmation. [Staging fixture](../../test/fixtures/export.csv)
```

Refresh the section when relevant context changes during an authorized task update, including pause or handoff. For existing tasks, add it at the next such update. Preserve any source covered by whole-file approval and use the existing revision process when its contents need to change. Route changes to approved requirements or terms through their owning review. [Draft and approved versions](#draft-and-approved-versions)

On a writable `groom`, `plan`, or `resume`, check for a [saved grind handoff](grind.md#save-the-handoff) linked from the task or named by its ID. Reuse evidence for the current version and link relevant findings here.

When a source controls an approval, quote the minimum exact requirement in the marked roadmap or plan, or cite an immutable commit, release, or decision and the relevant section. Keep links to current documents in **Context sources** for navigation. If a source moves or becomes unavailable, verify the cited version before using a replacement. Treat newer requirements as proposed until the owning review accepts them. Reopen Roadmap Review for changes to requirements or gate rules and Approve for changes confined to plan terms.

## Record a checkpoint

At a gate, stage change, pause, or handoff, update the task record and its [structured checkpoint](workspace-review.md#task-checkpoints). Preserve the exact accepted roadmap and plan versions. Use [workflow evidence](workflow-evidence.md) to bind those versions to the starting inventory, candidate, and Quality checks. Keep the receipt with the task's evidence.

Record the intent, governing roadmap and plan, approval references, stage, status, worktree or branch, and candidate. Link consequential test results, reviews, findings, decisions, or experiments. On pause, record the blocker and unblock condition. Include the next action and owner, and the final Git reference at handoff. Refer to shared rules and proofs by path. Preserve relevant uncommitted changes and keep new evidence concise.

For delegated work, link the latest [context dispatch receipt](worker-context.md#save-dispatch-evidence) in `contextDispatch` when saving the checkpoint. Use a fresh preview when resuming an assignment.

Record when the human closes or supersedes a task. New requests and actionable Git or CI findings can enter grooming while other authorized work continues. Keep proposed decisions labeled until approved. Save lasting design decisions in the repo's established docs and standing instructions in its reviewed agent guidance. Link to sensitive evidence or use sanitized excerpts.

For material issues or unplanned rework, run the [recurrence check](investigation.md#recurring-issues-and-rework) at the next gate, state change, pause, or handoff. Report pending patterns and link the acknowledgment from the task record. Read-only commands can inspect recorded patterns.

For an enabled [guardrail hook](guardrail-hook.md), keep active state aligned with the approved roadmap, plan, and failing-test evidence. Use covered structured editing tools. Apply the same protections across all tools during delivery and review.
