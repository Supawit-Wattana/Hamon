# Hamon Overdrive Review

Open `.overdrive/review/index.html` from the active workdir. This offline page contains Overview, Roadmap, Design, Architecture, and Infrastructure as Code. Share this path for every Overdrive walkthrough. Use the tab and revision label to identify what the human is reviewing. A link can include `#roadmap` or `#architecture` followed by `?revision=` and the URL-encoded workspace-relative path of the frozen snapshot.

## Theme

The **Theme** selector is in the header beside the Hamon Overdrive wordmark. **System default** is selected on first open and follows changes to your device’s appearance. Choose **Light** or **Dark** to set a fixed theme. Your browser remembers the choice across reloads when local storage is available. Select **System default** to clear the override.

## Review tabs

- **Overview** shows the current task checkpoint, reviews awaiting attention, and open decisions and issues. An active guardrail selects its task. Otherwise, the page selects a single unfinished checkpoint. Its verified roadmap binding takes precedence. Within one unbound roadmap stream, the latest accepted revision is selected by `R<number>` or recorded revision dates. Ambiguous streams or versions are reported.
- **Roadmap and Architecture** load the frozen artifacts under `.overdrive/evidence/roadmap-review/` and `.overdrive/evidence/architecture-review/`. Record [roadmap acceptance](workflow-evidence.md#roadmap-review-and-approve) to show the exact accepted round before planning. Earlier draft rounds stay in history and leave the review queue. Architecture history includes [pre-edit implementation maps](../subskills/overdrive-review/references/architecture.md#build-the-implementation-map) and candidate snapshots. Apply the gates with the workflow receipt and candidate evidence.
- **Design** shows frozen frontend and backend designs and their recorded decisions. [Design snapshots](#design-snapshots)
- **Infrastructure as Code** combines Terraform state, plan, and parsed IaC AST when supplied. Resource context uses state first, plan second, and AST third. The plan supplies proposed actions and readiness. Use browser imports for the current session or [save a sanitized revision](#save-infrastructure-history) for history.

Select a map card to open its inspector. Drag the canvas to pan, use **Zoom in** or **Zoom out**, and use **Fit map** to see the full graph. From the focused canvas, arrow keys pan, plus and minus zoom, and Home fits the map. Use **Flows** to bring each step into view and **Compare** to inspect saved revisions from the same review group.

## Task checkpoints

At a saved stage change, update one fenced `overdrive-checkpoint` block in `.overdrive/tasks/<task-id>.md`. Keep the block outside the approved roadmap and plan sections. The task Markdown remains the user-facing record.

```overdrive-checkpoint
{
  "schemaVersion": 1,
  "stage": "quality",
  "status": "blocked",
  "owner": "Delivery owner",
  "next": "Rerun the required export check",
  "blocker": "The export check failed",
  "workflow": ".overdrive/evidence/workflow/T1.json"
}
```

Use `groom`, `plan`, `implementation`, `review`, `quality`, `handoff`, or `done` for `stage` and `pending`, `in-progress`, `blocked`, `paused`, or `done` for `status`. Add the exact candidate digest in `candidate` when available. Set `checks` to the saved check receipt if its path differs from the standard location next to the workflow receipt.

Use the whole-file acceptance proof returned by `roadmap-accept` in `roadmap` when the task adopts that roadmap. An approved receipt for an earlier roadmap stays associated with its historical evidence. Live approval requires a receipt matching the bound roadmap and stops at a blocked or paused planning checkpoint. Save the whole-file `findings` proof with the reviewed candidate. [Candidate findings evidence](workflow-evidence.md#record-candidate-findings)

Link the human Quality decision as a whole-file `qualityDecision` proof. The proved JSON contains `task`, `workflow`, `candidate`, `planSha256`, `termsSha256`, `outcome` (`approved` or `changes-requested`), `by`, and `reference`. The viewer reports check verification, the human decision, and Git handoff. The verifier blocks Quality and handoff on a current request for changes. [Quality verification](workflow-evidence.md#candidate-and-quality)

## Refresh the review page

Run the refresh helper from the active workdir after recording a task checkpoint or new structured approval, design, Quality, or handoff evidence. Use it to rebuild the page in an existing workspace. The standard checks path is `.overdrive/evidence/workflow/<receipt-name>-checks.json` beside `<receipt-name>.json`. The handoff receipt in the same directory links the exact workflow and checks paths. Standalone [reviews](../subskills/overdrive-review/SKILL.md) use the existing page and report missing or stale evidence in chat.

```shell
node "<installed-overdrive>/scripts/workspace-review.mjs"
```

Replace `<installed-overdrive>` with the absolute path of the package loaded by the active harness. Keep `.overdrive/review/` out of Git. Publish or archive the independent evidence according to the workspace's existing rules. Share only a sanitized review page if the recorded evidence contains sensitive text.

After updating the installed skill, use [`$overdrive migrate`](../subskills/overdrive-migrate/SKILL.md#upgrade-the-workspace) to update storage rules and rebuild the shared page together.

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

When a task needs design review, prepare a scratch JSON with `title`, `summary`, and `sourceProof` from the [proof helper](workflow-evidence.md#roadmap-review-and-approve). Set `roadmapArtifact` to the exact frozen roadmap for a required Design approval. The recorder saves its digest and the Design tab shows its declared rules. Include one or both design tracks, `frontend` and `backend`. Each has `nodes` and optional `edges` and `decisions`. Nodes have `id`, `name`, `summary`, and acceptance `checks`. Frontend nodes add a `preview` with `message` and `action`. Backend nodes add a plain-text `contract` field map. Each edge supplies `from`, `to`, and `label` within its track. Open decisions have `question`, `owner`, and optional `rationale`.

```shell
node "<installed-overdrive>/scripts/design-evidence.mjs" record T1 D1 .overdrive/scratch/design.json
node "<installed-overdrive>/scripts/workflow.mjs" proof .overdrive/evidence/design-review/T1/D1.json
```

Present the Design revision and its exact SHA-256. After the review, prepare a JSON with that digest as `designSha256`, `outcome` set to `approved` or `changes-requested`, and the reviewer's `by` and decision `reference`. Save it with the recorder and link the frozen design and decision from the task record.

```shell
node "<installed-overdrive>/scripts/design-evidence.mjs" decide T1 D1 .overdrive/scratch/design-decision.json
```

The recorder preserves each stored revision and decision. For `T1` and `D1`, the decision is stored at `.overdrive/evidence/design-review/T1/decisions/D1.json`. Use a distinct revision for each changed design. Older hand-written snapshots remain visible as legacy evidence.
