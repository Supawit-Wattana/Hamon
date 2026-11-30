# Hamon Overdrive Review

Open `.overdrive/review/index.html` from the active workdir. This offline page contains Overview, Roadmap, Design, Architecture, and Infrastructure as Code. Share this path for every Overdrive walkthrough. Use the tab and revision label to identify what the human is reviewing. A link can include `#roadmap` or `#architecture` followed by `?revision=` and the URL-encoded workspace-relative path of the frozen snapshot.

## Theme

The **Theme** selector is in the header beside the Hamon Overdrive wordmark. **System default** is selected on first open and follows changes to your device’s appearance. Choose **Light** or **Dark** to set a fixed theme. Your browser remembers the choice across reloads when local storage is available. Select **System default** to clear the override.

## Review tabs

- **Overview** shows the current task checkpoint, reviews awaiting attention, and open decisions and issues visible in the loaded evidence. An active guardrail selects its task. Without one, the page selects a single unfinished checkpoint and reports when several could be current.
- **Roadmap and Architecture** load the frozen artifacts under `.overdrive/evidence/roadmap-review/` and `.overdrive/evidence/architecture-review/`. Their builders update the shared page automatically. Older snapshots saved at those paths are also included. Keep proof references on the frozen artifacts. Use the workflow receipt and the existing verification procedures to apply the gates.
- **Design** reads saved frontend and backend review evidence. See [design snapshots](#design-snapshots).
- **Infrastructure as Code** accepts Terraform state, plan, or parsed IaC AST. Resource context uses state, then plan, then AST. Use browser imports for this session or [save a sanitized revision](#save-infrastructure-history) for later review.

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

To display a human Quality decision, link a whole-file proof as `qualityDecision` after the decision is recorded. The proved JSON contains `task`, `workflow`, `candidate`, `planSha256`, `termsSha256`, `outcome` (`approved` or `changes-requested`), `by`, and `reference`. The displayed check verification, human decision, and Git handoff each use their own evidence. A candidate with verified checks can still await a human decision or handoff.

## Refresh the review page

Run the refresh helper from the active workdir after recording a task checkpoint or new structured approval, design, Quality, or handoff evidence. Use it to rebuild the page in an existing workspace. The standard checks path is `.overdrive/evidence/workflow/<receipt-name>-checks.json` beside `<receipt-name>.json`. The handoff receipt in the same directory links the exact workflow and checks paths. Standalone [reviews](../subskills/overdrive-review/SKILL.md) use the existing page and report missing or stale evidence in chat.

```shell
node "<installed-overdrive>/scripts/workspace-review.mjs"
```

Replace `<installed-overdrive>` with the absolute path of the package loaded by the active harness. Keep `.overdrive/review/` out of Git. Publish or archive the independent evidence according to the workspace's existing rules. Share only a sanitized review page if the recorded evidence contains sensitive text.

After updating the installed skill, use [`$overdrive migrate`](../subskills/overdrive-migrate/SKILL.md#upgrade-the-workspace) to update storage rules and rebuild the shared page together.

## Save infrastructure history

From the active workdir, run the recorder with the stack and environment identifier, a revision, and at least one source. Use a Terraform state JSON file, a plan exported with `terraform show -json`, or the same parsed AST accepted by the browser import.

```shell
node "<installed-overdrive>/scripts/infrastructure-evidence.mjs" \
  --stack reports-staging --revision I1 \
  --state .overdrive/scratch/state.json --plan .overdrive/scratch/plan.json --ast .overdrive/scratch/ast.json
```

The recorder freezes `.overdrive/evidence/infrastructure-review/reports-staging/I1.json` and refreshes the workspace page. Saved revisions show source names, resource provenance, actions, dependencies, and check results. Raw Terraform documents, values, and problem messages stay out of the saved evidence. Use Compare for saved summaries from the same stack. Redacted string-keyed and deposed instance numbers are assigned independently in each revision. Review source basenames, resource labels, and relative AST paths before sharing saved summaries.

## Design snapshots

When a task needs design review, save a new `.overdrive/evidence/design-review/<task-id>/<revision>.json` with `title`, `summary`, and `sourceProof` from the [proof helper](workflow-evidence.md#roadmap-review-and-approve). Point optional `roadmapArtifact` at the frozen roadmap artifact to display its declared rules. Add `frontend` and/or `backend` objects with `nodes` and optional `decisions`. Each node has `id`, `name`, `summary`, and an array of acceptance `checks`. Frontend nodes add a `preview` with `message` and `action`. Backend nodes add a `contract` mapping field names to plain text. Each open decision has `question`, `owner`, and optional `rationale`. Use a distinct revision for each proposed change so the Design tab can compare it with earlier versions.
