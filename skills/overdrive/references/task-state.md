# Overdrive task state

Legacy task reference. For milestone records, use [milestone delivery](milestone-workflow.md). Choose the route by record type.

## Workdir storage

Use the active Git worktree root, or the selected project directory before Git exists. New workspaces use `.hamon/workspace.json` schema version 4 and these domain folders:

| Path under `.hamon/` | Records |
|---|---|
| `requirements/` | Requirement revisions and acceptance. |
| `delivery/{tasks,milestones,roadmaps,plans,milestone-plans}/` | Task checkpoints, milestone state and delivery plans. |
| `coordination/{exchanges,assignments,workers}/` | Spin exchanges, delegation receipts and worker bindings. |
| `evidence/` | Shared retained observations, candidates, workflow receipts and frozen evidence. |
| `config/` | Guardrail and context policies. |
| `runtime/` and `runtime/locks/` | Active guardrail state and writer locks. |
| `review/` | Generated Review pages and layouts. |
| `scratch/` | Temporary inputs and commands. |
| `migrations/` | Migration manifests, retained originals and recovery records. |

Keep durable domain records, config, evidence and migration records trackable. Keep runtime, generated Review and scratch out of commits. Use separate scratch subdirectories for concurrent tasks and run repository commands from the appropriate workdir. Keep the Mermaid diagram in the roadmap JSON.

A legacy-only `.overdrive/` workspace stays usable through its compatible layout until explicit [Spin migration](../../spin-migrate/references/recipes/upgrade-workspace.md). Use the selected physical root for new writes. The shared [boundary-aware mapping table](../scripts/workspace-paths.json) resolves canonical inputs before migration and historical paths after migration. Preserve immutable evidence bytes, proof digests, terms and retry payloads; aliases relocate metadata references without changing source/test assertions or free text. Both roots, symlink roots and an interrupted migration are conflicts. The `.hamon-migration.json` journal blocks normal writers until the same migration command completes recovery.

## Naming

- **New IDs.** Run the package helper from the project or Git worktree root. It prints an ID with the first 12 uppercase hexadecimal characters of a SHA-256 digest. Pass a stable creation key, such as a source reference or the parent ID and revision number. Omit `--key` to use a fresh UUID when there is no stable source. The helper checks the full ID case-insensitively in its scope and hashes a distinct key if the result is occupied. Pass repeatable `--used ID` options for IDs already assigned in the same scope whose records have yet to be saved.
- **Task IDs.** Use the `task` mode during grooming or adoption when a task has no ID. The helper uppercases ASCII letters and turns runs of other characters into hyphen separators. Use a source reference such as `PAY-42`, a short outcome phrase, or a romanized phrase for a title in another script. Task IDs are scoped to the workspace, including saved cards and checkpoints. Keep external references in the task record.
- **Version and document IDs.** Use `roadmap` for `version` in the canonical roadmap and `plan` for `record.plan.id` in the workflow request. The helper checks versions within the named roadmap stream or task. For document or topic IDs, use `scoped` and pass every assigned ID in the relevant scope with `--used`.
- **Existing IDs.** Carry an assigned or externally supplied ID forward with its saved spelling across edits, draft rounds, resumes, and migrations.
- **Records and artifacts.** Use the exact task ID in `<task-id>.json` and task-specific snapshot paths. Use a shared basename for the workflow receipt and its matching `-checks.json` and `-handoff.json` receipts. Use the task ID for the initial plan and `<TASK-ID>-<PLAN-ID>` for an amendment. Keep earlier receipts at their saved paths. [Evidence layout](workflow-evidence.md) · [Snapshot paths](../../overdrive-review/references/workspace-review.md)
- **Repository changes.** Follow the project's naming conventions for source files, symbols, tests, and Git refs. Use nearby code as a guide when conventions are implicit. Include planned renames and affected paths in the approved scope.

```sh
id_helper="<installed-overdrive>/scripts/generate-id.mjs"
node "$id_helper" task "Report CSV export" --key report-csv-export
node "$id_helper" roadmap reports R1 --key reports:coarse:1
node "$id_helper" plan "$task" P1 --key "${task}:plan:1"
node "$id_helper" scoped CSV-DATE-CASE --key csv-date:invalid-range --used "$previous_case"
```

## Draft and approved versions

Generate new versions with the [ID helper](#naming). Start with roadmap prefix `R1` and plan prefix `P1` unless the project has a version scheme. While a version awaits approval, keep its full version ID. Save a changed roadmap round or update the draft plan through the CLI. Use the returned proof for any approval still due. When the recorder reuses a revision, use its saved link and decision. [Revision rules](../../overdrive-review/references/workspace-review.md#save-a-changed-revision)

Generate a separate roadmap version for the first refinement of a coarse draft, for promotion into delivery, or for an amendment to an accepted version. Generate a new plan version for any amendment to an approved plan. Apply the new terms after the human accepts the exact evidence. When a task adopts a roadmap amendment, bind the checkpoint to its acceptance proof. If it needs a new plan, hold the saved stage for Approve. [Approval evidence](approval-evidence.md#roadmap-review-and-approve)

## Roadmap order

Review orders each roadmap stream newest first. Standard revisions use the numeric `R<number>` prefix, including legacy revisions without a suffix. Custom IDs use the recorded revision date. Within each revision, present tasks in dependency order. Acceptance of the exact version establishes the governing roadmap for delivery.

For an existing `.overdrive/roadmap.md` history, keep the newest entry first. If reordering a legacy file, move approved sections with markers and contents intact and recheck their [proofs](approval-evidence.md#roadmap-review-and-approve). Preserve whole-file proofs at their original paths.

## Context sources

When creating, planning, or adopting a task, save `contextSources` in its JSON checkpoint as `[{"path":"docs/requirements.md","note":"CSV date range uses UTC"}]`. Use worktree-relative paths and link the smallest set of authoritative sources needed to resume. Record material unknowns and their decision owners. Keep sensitive details in their source. For legacy records, also read the existing **Context sources** section.

For example, a task record could include these entries.

```markdown
## Context sources

- Export must include every matching row. [Export requirements](../../docs/reports.md#csv-export)
- Open — Is the staging fixture representative? Data Platform owns confirmation. [Staging fixture](../../test/fixtures/export.csv)
```

Refresh the section when relevant context changes during an authorized task update, including pause or handoff. For existing tasks, add it at the next such update. Preserve any source covered by whole-file approval and use the existing revision process when its contents need to change. Route changes to approved requirements or terms through their owning review. [Draft and approved versions](#draft-and-approved-versions)

On a writable `groom`, `plan`, or `resume`, check for a [saved grind handoff](../../overdrive-grind/references/grind-handoff.md#save-the-handoff) linked from the task or named by its ID. Reuse evidence for the current version and link relevant findings here.

When prior workspace experience can inform the next decision on `groom` or `resume`, [look up the matching learning scope](wrap-up.md#reuse-a-lesson) after reading the task context.

When a source controls an approval, quote the minimum exact requirement in the marked roadmap or plan, or cite an immutable commit, release, or decision and the relevant section. Keep links to current documents in **Context sources** for navigation. If a source moves or becomes unavailable, verify the cited version before using a replacement. Treat newer requirements as proposed until the owning review accepts them. Reopen Roadmap Review for changes to requirements or gate rules and Approve for changes confined to plan terms.

## Stage transitions

For an existing checkpoint, keep the saved stage or advance through `groom → grind → plan → implementation → review → quality → handoff → done`. **Promote only when the current stage's required work is complete and the next stage's prerequisites and authorization verify against the exact current artifact.** Apply these conditions at each boundary.

| Transition | Ready when |
|---|---|
| Groom → Grind | The frozen paper-only snapshot is bound in `roadmapDraft` and covers the coarse cards for refinement. |
| Grind → Plan | The exact delivery revision is accepted and bound in `roadmap`. Resolve decisions that affect card readiness through Groom recovery while keeping the saved `grind` stage. Existing accepted direct delivery roadmaps can enter Plan. |
| Plan → Implementation | The exact plan is approved, the Git base and prerequisites verify, and any required guardrail is active for that plan in the worktree. |
| Implementation → Review | Implementation-exit checks pass on the current candidate. Its required frozen Architecture revision is verified and available in Review. |
| Review → Quality | The current candidate's findings and reviewer decisions are recorded as required. Resolve blocking findings and requests for changes before advancing. |
| Quality → Handoff | All required Quality checks pass for a worktree endpoint. A Git endpoint requires pre-commit evidence and authorization for the next Git action. Hosted checks that need the authorized commit can remain pending. Attempt the generated local Markdown report as an audit operation; its absence does not block an otherwise verified Handoff. |
| Handoff → Done | Final Quality and endpoint evidence verify for the candidate and commit saved at Handoff. Save any replacement candidate at Handoff and reverify it before completion. |

Apply [open-decision triage](open-decisions.md) before treating an unanswered question as a hold; medium/low decisions cannot pause the flow, while required authority and results remain independently enforced. If a required result or prerequisite is missing, stale, failed, or awaiting a human decision at the boundary, keep the saved `stage`. Use `paused` for a human decision and `blocked` for an unmet prerequisite or failed check. Record the attempted next stage, the failed rule or missing evidence, the unblock condition, and the next action and owner. Use authorized in-scope technical correction or approved test-environment restoration without asking for approval again. Ask the workspace owner or designated reviewer when the next action needs their actual decision or changed approved terms, with the smallest viable recovery and its effect on the affected work. Apply [verification-result classification and scoped recovery](verification-flow.md#scope-recovery-to-the-dependency); continue independent authorized work. Preserve the existing evidence and work while waiting for the answer. On resume, recheck the blocker and repeat the question only if a new decision is needed.

Use the declared failure route to choose the recovery. Run in-scope test-first fixes or revalidate earlier evidence as recovery work at the saved stage. Use Approve for changed plan terms and Roadmap Review for changed requirements, roadmap scope, or gate rules. Reopening a review or rerunning an earlier check leaves the saved stage in place. Bind newly approved evidence and reverify the applicable checks before continuing. A direction to continue only authorizes the agreed action within the applicable gate rules.

Expected RED and scheduled checks already running are part of their current stage. For example, an authorized commit awaiting required hosted CI stays at `handoff` with the commit and check link. If CI fails or its result becomes unavailable, hold `handoff` and ask the owner how to proceed. If a verified handoff later becomes unverifiable, report reconciliation against `done/done` and preserve its receipt.

## Record a checkpoint

At a gate, stage change, pause, or handoff, use the checkpoint writer. Prepare a JSON request in scratch with `expected` set to the whole task file SHA-256 from `workflow.mjs proof` or `null` for a missing task file, and `checkpoint` set to the full proposed [schema 3 checkpoint](checkpoint-evidence.md#task-checkpoints). Carry forward applicable fields from the existing block.

```sh
node "<installed-overdrive>/scripts/workspace-review.mjs" update checkpoint "$task" .hamon/scratch/checkpoint.json
```

The writer checks the prior file under a lock, verifies the evidence required to advance, and refreshes the shared page. When updating a legacy Markdown checkpoint, use its current digest as `expected`. The CLI writes JSON and links the original file without altering its bytes. Use the returned JSON path and digest on subsequent writes. Save and verify required candidate evidence at the current stage before its dependent boundary. Attempt the Review refresh as an audit operation; report a missing or stale page without blocking the transition. Bind amendments at the saved stage. On a binding change the writer clears the old live candidate and its associated receipts from the checkpoint. Preserve the original receipts in history.

For a hold, set `recovery` with `stage`, `rule`, and `condition`. Before clearing the hold, save a whole-file `resolution` proof under `.hamon/evidence/` for a JSON observation with `task`, `checkpointSha256` (the held task file's current SHA-256), `outcome: "resolved"`, `by`, and `reference`. For a pause, use the saved decision owner. Clear the hold at the saved stage and verify the next promotion separately.

Record the intent, governing roadmap and plan, approval references, stage, status, worktree or branch, and candidate. Link consequential test results, reviews, findings, decisions, or experiments. On pause, record the blocker and unblock condition. Include the next action and owner, and the final Git reference at handoff. Refer to shared rules and proofs by path. Preserve relevant uncommitted changes and keep new evidence concise.

For delegated work, link the latest [context dispatch receipt](worker-context.md#save-dispatch-evidence) in `contextDispatch` when saving the checkpoint. Use a fresh preview when resuming an assignment.

When the human closes or supersedes a task, save `closure` with `kind` (`closed` or `superseded`), `by`, and `reference`. Add `replacement` with the successor task ID for supersession. Keep the saved stage and release any active hook state for that task before switching work. Status and Review omit closed and superseded tasks from automatic selection. New requests and actionable Git or CI findings can enter grooming while other authorized work continues.

For material issues or unplanned rework, run the [recurrence check](investigation.md#recurring-issues-and-rework) at the next gate, state change, pause, or handoff. Report pending patterns and link the acknowledgment from the task record. Read-only commands can inspect recorded patterns.

For an enabled [guardrail hook](guardrail-hook.md), keep active state aligned with the approved roadmap, plan, and failing-test evidence. Use covered structured editing tools. Apply the same protections across all tools during delivery and review.

## Report the outcome

At a command boundary, give the verified result and its evidence link, the first unresolved condition or decision if present, and one concrete next action with its owner. Link the exact revision or candidate when one governs the result. If the user can take the next action with an Overdrive command, give that command. If no action is pending, say so.

For an existing task, use the current checkpoint's `stage`, `status`, `owner`, `next`, `blocker`, and `recovery` as applicable. Treat `recovery.stage` as the procedure to run while keeping the saved stage. For example, report **Grind / paused**, **Recovery: Groom**, **Next: confirm UTC precision**, and the saved decision owner. Include the condition that clears the hold. Report independent setup blockers separately.

Use the [checkpoint writer](#record-a-checkpoint) only when the selected operation authorizes a state update. Read-only operations report the observed state in chat.
