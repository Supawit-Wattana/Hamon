# Hamon Overdrive Review

Open `.overdrive/review/index.html` from the active workdir. This offline page contains Overview, Roadmap, Plan, Design, Architecture, Infrastructure as Code, and Changes. Share the tab and exact revision under review. A link can include `#roadmap`, `#plan`, or `#architecture` followed by `?revision=` and the URL-encoded workspace-relative evidence path.

## Theme

The **Theme** selector is in the header beside the Hamon Overdrive wordmark. **System default** is selected on first open and follows changes to your device’s appearance. Choose **Light** or **Dark** to set a fixed theme. Your browser remembers the choice across reloads when local storage is available. Select **System default** to clear the override.

## Review tabs

- **Overview** shows the current task checkpoint, reviews awaiting attention, and open decisions and issues. An active guardrail selects its task. Otherwise, the page selects a single unfinished checkpoint. Its verified roadmap binding takes precedence. Within one unbound roadmap stream, the latest accepted revision is selected by `R<number>` or recorded revision dates. Ambiguous streams or versions are reported.
- **Roadmap and Architecture** load the frozen artifacts under `.overdrive/evidence/roadmap-review/` and `.overdrive/evidence/architecture-review/`. Record [roadmap acceptance](workflow-evidence.md#roadmap-review-and-approve) to show the exact accepted round before planning. Earlier draft rounds stay in history and leave the review queue. Architecture history includes [pre-edit implementation maps](../subskills/overdrive-review/references/architecture.md#build-the-implementation-map) and candidate snapshots. Apply the gates with the workflow receipt and candidate evidence.
- **Plan** shows the proved task-plan text, scope and Git endpoint, planned checks, and the saved Approve decision for each plan version. [Plan Review](#plan-review)
- **Design** shows frozen Frontend, Backend, and System Design tracks, with their maps, decisions, and review history. [Design snapshots](#design-snapshots)
- **Infrastructure as Code** combines Terraform state, plan, and parsed IaC AST when supplied. Resource context uses state first, plan second, and AST third. The plan supplies proposed actions and readiness. Use browser imports for the current session or [save a sanitized revision](#save-infrastructure-history) for history.
- **Changes** lists staged, unstaged, untracked, and conflicted paths in the active Git worktree. It records filenames and status, including the previous path for a rename, and excludes ignored files and `.overdrive/`. From Overview, select **View changes**. [Refresh the review page](#refresh-the-review-page) and reload the browser to capture newer worktree changes.

Each map header shows the selected revision’s progression, including review status, Quality, Git handoff, or Terraform plan readiness where available. The pill stays visible in **Flows**. Select a map card to open its inspector. Drag the canvas to pan, use **Zoom in** or **Zoom out**, and use **Fit map** to see the full graph. From the focused canvas, arrow keys pan, plus and minus zoom, and Home fits the map. Use **Flows** to bring each step into view and **Compare** to inspect saved revisions from the same review group.

History groups saved revisions by roadmap stream, task ID, or infrastructure stack. It sits beside the map on wide screens and above it on narrower screens. The selected group opens automatically, and a checkmark identifies the selected revision. Dates use the browser's locale. Select any revision to open its map in **Snapshot**, or its **Document** in the Plan tab. Design keeps the selected track when it has evidence for that revision and opens an available track otherwise.

The viewer shows saved task and revision IDs using their existing spelling. Generated labels follow the [naming conventions](task-state.md#naming). History shows a Blueprint as `BLUEPRINT-<12 uppercase hex digits>` and a local infrastructure import as `LOCAL-1`, `LOCAL-2`, and so on. **Evidence** shows the full saved artifact path and proof. Saved revision links use the artifact path.

**WIP** marks the latest open draft in each roadmap stream, the latest design per task awaiting a decision or changes, the current unfinished task’s architecture map, and the latest Terraform plan per stack that still needs review. Look for it beside the revision in history and in the selected map header, including **Flows**.

In **Architecture**, **Blueprint** identifies the pre-edit map and **Passed** identifies a saved candidate with verified passing checks. Use **Gates** to see the human Quality decision and Git handoff. In **Snapshot**, expand **Changed files** above the code map to see the selected candidate’s added, modified, and deleted paths. Select a linked path to open its map card and inspector. The file list comes from the frozen candidate, so changing revisions also changes the list. Use **Changes** for the Git worktree at review generation.

## Plan Review

Save the draft workflow record and compute the [plan and terms digests](workflow-evidence.md#plan-approval). Refresh the shared page after each draft update. Open the Plan tab and verify the draft version and full digests in **Evidence**. Link the exact workflow record in the browser, for example `#plan?revision=.overdrive%2Fevidence%2Fworkflow%2FT1-P2.json`.

Start in **Document** for the formatted plan and use **Contents** to jump between sections. **Source** shows the exact verified Markdown. **Compare** formats both saved versions of the same task. Walk the reviewer through the plan, **Scope**, **Gates**, and **Test cases**. Present the exact draft and request the human's decision. If the plan evidence cannot be verified, keep Approve open and record the blocker. Record decisions through the [Approve procedure](workflow-evidence.md#plan-approval), then refresh the viewer.

The Plan tab loads existing workflow records and their proved plan source. With section markers, the offline page embeds only that section. Review plan text, paths, and verifier commands before sharing the generated page.

## Task checkpoints

At a saved stage change, update one fenced `overdrive-checkpoint` block in `.overdrive/tasks/<task-id>.md`. Keep the block outside the approved roadmap and plan sections. The task Markdown remains the user-facing record.

```overdrive-checkpoint
{
  "schemaVersion": 2,
  "stage": "quality",
  "status": "blocked",
  "owner": "Delivery owner",
  "next": "Rerun the required export check",
  "blocker": "The export check failed",
  "workflow": ".overdrive/evidence/workflow/T1.json"
}
```

Use `groom`, `plan`, `implementation`, `review`, `quality`, `handoff`, or `done` for `stage` and `pending`, `in-progress`, `blocked`, `paused`, or `done` for `status`. Add the exact candidate digest in `candidate` when available. Set `checks` to the saved check receipt if its path differs from the standard location next to the workflow receipt.

Use `done` in both fields after verifying the delivery receipt. Record `workflow`, `candidate`, and the worktree-relative `handoff` receipt path in that checkpoint. Save `commit` as soon as the Git candidate exists so a fresh session can inspect it while hosted checks are pending. Give every blocked or paused checkpoint an `owner`, `next`, and an explanation of the blocker. Older checkpoints remain readable and unverified completion claims appear for reconciliation.

Use the whole-file acceptance proof returned by `roadmap-accept` in `roadmap` when the task adopts that roadmap. An approved receipt for an earlier roadmap stays associated with its historical evidence. Live approval requires a receipt matching the bound roadmap and stops at a blocked or paused planning checkpoint. Save the whole-file `findings` proof with the reviewed candidate. [Candidate findings evidence](workflow-evidence.md#record-candidate-findings)

Link the human Quality decision as a whole-file `qualityDecision` proof. The proved JSON contains `task`, `workflow`, `candidate`, `planSha256`, `termsSha256`, `outcome` (`approved` or `changes-requested`), `by`, and `reference`. The viewer reports check verification, the human decision, and Git handoff. The verifier blocks Quality and handoff on a current request for changes. [Quality verification](workflow-evidence.md#candidate-and-quality)

## Refresh the review page

Run the refresh helper from the active workdir after recording a task checkpoint or new structured approval, design, Quality, or handoff evidence. Use it to rebuild the page in an existing workspace. The standard checks path is `.overdrive/evidence/workflow/<receipt-name>-checks.json` beside `<receipt-name>.json`. The handoff receipt in the same directory links the exact workflow and checks paths. Standalone [reviews](../subskills/overdrive-review/SKILL.md) use the existing page and report missing or stale evidence in chat.

```shell
node "<installed-overdrive>/scripts/workspace-review.mjs"
```

Replace `<installed-overdrive>` with the absolute path of the package loaded by the active harness. Keep `.overdrive/review/` out of Git. Publish or archive the independent evidence according to the workspace's existing rules. Share only a sanitized review page if the recorded evidence contains sensitive text.

After updating the installed skill, use [`$overdrive migrate`](../subskills/overdrive-migrate/SKILL.md#upgrade-the-workspace) to update storage rules and rebuild the shared page together.

### Checkpoint consistency

Save the required evidence, verify it, update the checkpoint, then refresh the review. During refresh, the helper compares saved task records with their linked receipts and includes any mismatch in Overview warnings with its path and owner. An exact verified handoff saved before the checkpoint advanced is reported for reconciliation. The checkpoint stays at its recorded stage until the agent verifies the receipt and saves the update during authorized work.

`$overdrive status <task>` compares that task's saved checkpoint, linked receipts, and proved inputs with their fingerprint embedded in the generated review. `reviewSync` reports `current`, `stale`, `missing`, or `unverified`. `current` means the page reflects those saved records, including any outstanding evidence warnings. Refresh and reload after a stale or missing page. Use the normal Git candidate checks for worktree edits and refresh the Changes tab when you need a newer worktree snapshot.

## Save infrastructure history

From the active workdir, run the recorder with the stack and environment identifier, a revision, and at least one source. It accepts a Terraform v4 state file or state JSON export, a plan exported with `terraform show -json`, or the parsed AST format accepted by the browser import.

```shell
node "<installed-overdrive>/scripts/infrastructure-evidence.mjs" \
  --stack reports-staging --revision I1 \
  --state .overdrive/scratch/state.json --plan .overdrive/scratch/plan.json --ast .overdrive/scratch/ast.json
```

The recorder freezes `.overdrive/evidence/infrastructure-review/reports-staging/I1.json` and refreshes the workspace page. Saved revisions show source names, resource provenance, actions, dependencies, check results, and Terraform's `complete` and `applyable` flags when present. Overview surfaces incomplete plans and unknown Terraform checks. Raw Terraform documents, values, and problem messages stay out of the saved evidence. Use Compare for saved summaries from the same stack. Redacted string-keyed and deposed instance numbers are assigned independently in each revision. Review source basenames, resource labels, and relative AST paths before sharing saved summaries.

When this revision reviews an approved delivery, append `--workflow .overdrive/evidence/workflow/T1.json` to bind the plan summary to the current verified worktree candidate. Add `--commit <full-id>` to bind a committed candidate. The Gates and Tests panels show applicable workflow evidence alongside plan-time Terraform results. Refresh after recording the Quality decision to display the outcome for that candidate.

## Design snapshots

When a task needs design review, prepare a scratch JSON with `title`, `summary`, and `sourceProof` from the [proof helper](workflow-evidence.md#roadmap-review-and-approve). Set `roadmapArtifact` to the exact frozen roadmap for a required Design approval. The recorder saves its digest and the Design tab shows its declared rules. Include the relevant tracks, `frontend`, `backend`, or `system`. Each has `nodes` and optional `edges` and `decisions`. Nodes have `id`, `name`, `summary`, and acceptance `checks`. Each edge supplies `from`, `to`, and `label` within its track. Open decisions have `question`, `owner`, and optional `rationale`.

- **Frontend** nodes add a `preview` with `message` and `action` for a screen state.
- **Backend** nodes add a plain-text `contract` field map for a service or API step.
- **System Design** nodes represent components such as clients, services, data stores, queues, and external systems. Use directed edges to label what crosses each boundary. Add a plain-text `details` field map for relevant facts such as `Boundary`, `Data ownership`, `Failure mode`, `Recovery`, and `Tradeoff`. Use acceptance checks for verifiable behavior and decisions for unresolved design choices.

Use **System Design** when a change spans system boundaries or changes data ownership, deployment topology, or reliability behavior. Add an optional plain-text `contract` field map to a `system.edges` entry to describe the data exchanged across that connection. Record the interface or protocol, payload or request and response, and relevant error, ordering, or retry behavior. For example, a queue edge can describe `Interface` as `export.requested.v1`, `Message` as `jobId: UUID, region: string`, and `Delivery` as `At least once. Deduplicate by jobId.`

From either connected component, expand **Connections → Data contract** in the inspector. Open **Flows** to walk through the components and **Compare** to inspect component details, connections, and contract changes across revisions. Link a specific System Design revision with `#design?revision=<encoded-evidence-path>&track=system`.

```shell
node "<installed-overdrive>/scripts/design-evidence.mjs" record T1 D1 .overdrive/scratch/design.json
node "<installed-overdrive>/scripts/workflow.mjs" proof .overdrive/evidence/design-review/T1/D1.json
```

Present the Design revision and its exact SHA-256. After the review, prepare a JSON with that digest as `designSha256`, `outcome` set to `approved` or `changes-requested`, and the reviewer's `by` and decision `reference`. Save it with the recorder and link the frozen design and decision from the task record.

```shell
node "<installed-overdrive>/scripts/design-evidence.mjs" decide T1 D1 .overdrive/scratch/design-decision.json
```

The recorder preserves each stored revision and decision. For `T1` and `D1`, the decision is stored at `.overdrive/evidence/design-review/T1/decisions/D1.json`. Use a distinct revision for each changed design. Older hand-written snapshots remain visible as legacy evidence.
