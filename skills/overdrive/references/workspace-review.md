# Hamon Overdrive Review

Open `.overdrive/review/index.html` from the active workdir to start on Overview. The offline page also contains Roadmap, Plan, Design, Architecture, Infrastructure, Traceability, and Changes. Share the tab and exact revision under review. For a saved review, use `#roadmap`, `#plan`, `#design`, `#architecture`, or `#infrastructure` followed by `?revision=` and the URL-encoded workspace-relative evidence path.

## Theme

Open the icon at the right side of the header to choose a theme. The menu marks the current choice with a checkmark. **System default** follows the device and uses a monitor icon. **Light** uses a sun and **Dark** uses a moon. Your browser remembers the choice when local storage is available. Select **System default** to clear the override.

## Review tabs

- **Overview** shows the current task, a horizontally scrolling **Needs review** queue, and paginated **Open decisions & issues**. Each roadmap stream contributes its latest open draft, the governing revision when bound, or its latest accepted revision. An active guardrail selects its task. Otherwise, the page selects a sole unfinished checkpoint and follows its verified roadmap binding. Within an unbound stream, revisions use `R<number>` or recorded dates. Ambiguous selection appears as a warning.
- **Roadmap and Architecture** load the frozen artifacts under `.overdrive/evidence/roadmap-review/` and `.overdrive/evidence/architecture-review/`. Record [roadmap acceptance](workflow-evidence.md#roadmap-review-and-approve) to show the exact accepted round before planning. Earlier draft rounds stay in history and leave the review queue. Architecture history includes [pre-edit implementation maps](../subskills/overdrive-review/references/architecture.md#build-the-implementation-map) and candidate snapshots. Apply the gates with the workflow receipt and candidate evidence.
- **Plan** shows the proved text, scope, endpoint, and planned checks. **Gates** shows the saved Approve decision and current delivery readiness separately. A checkpoint pause, stale approval, missing prerequisite, or paper-only hold can block a previously approved plan. [Plan Review](#plan-review)
- **Design** opens one high-level **System Design** map with data contracts, named flows, supporting screens and service contracts, traceability, and test suites. [Design snapshots](#design-snapshots)
- **Infrastructure** combines Terraform state, plan, and parsed IaC AST when supplied. Resource context uses state first, plan second, and AST third. The plan supplies proposed actions and readiness. Use browser imports for the current session or [save a sanitized revision](#save-infrastructure-history) for history.
- **Traceability** shows the delivery evidence for a selected task and its exact roadmap and plan revisions. [Delivery trace](#trace-a-task-from-requirements-to-delivery)
- **Changes** groups staged, unstaged, untracked, and conflicted paths in an expandable folder tree. Folder counts include nested files. File rows show status and the previous path for a rename. The worktree view excludes ignored files and `.overdrive/`. From Overview, select **View changes**. Use the [live review](#follow-git-changes-live) to follow Git updates or refresh the saved page for an updated snapshot.

Each map header shows the selected revision’s progression, including review status, Quality, Git handoff, or Terraform plan readiness where available. The pill stays visible in **Flows**. Select a map card to open its inspector. Drag the canvas to pan, use **Zoom in** or **Zoom out**, and use **Fit map** to see the full graph. From the focused canvas, arrow keys pan, plus and minus zoom, and Home fits the map. Use **Compare** to inspect saved revisions from the same review group.

**Flows** plays the walkthrough on the selected snapshot map. The current and next mapped steps are highlighted alongside their saved connections. Other map cards stay visible and selectable. Select any card on the route to jump to its step, or select a card outside the route to inspect it while preserving playback progress. A step without a recorded connection is shown as the next item in review order. Gate and evidence steps open their respective inspector views.

In **Compare**, pick a baseline with **Compare with**. The Snapshot canvas shows **Added**, **Edited**, and **Deleted** cards and highlights their changed connections. Unchanged cards stay in place for context. Select a deleted card to read the baseline evidence. Select an edited card and expand **Previous details** to review its earlier fields and connections. Open **Evidence → Revision field changes** for changes to revision-level fields such as roadmap scope, gate rules, or Terraform plan summaries.

History groups revisions by roadmap stream, task ID, or infrastructure stack. Always pin groups containing a **WIP** card at the top of every History and Revisions panel, and pin **WIP** cards first within each group. Within each priority, groups remain newest first by the date of their latest revision. Standard roadmap and plan revisions follow version order. Dated custom roadmap versions and Design, Architecture, and Infrastructure snapshots follow their recorded dates. Plan dates use the workflow receipt's last-modified timestamp. History sits beside the map on wide screens and above it on narrower screens. WIP groups open when you enter the tab, and the selected group opens automatically. A checkmark identifies the selected revision. Dates use the browser's locale. Select any revision to open its map in **Snapshot**, or its **Document** in the Plan tab.

Each history group shows at most one current approval. Numbered Roadmap and Design histories use the highest verified acceptance or approval. A Plan checkpoint's verified receipt takes precedence over version order. A custom Design history can use the exact approved Plan's Design proof. Architecture and Infrastructure require verified final Quality and use exact candidate and checkpoint bindings to resolve multiple verified revisions. Git candidates require evidence for the commit. Earlier verified decisions stay visible in history and in their Evidence or Gates. A draft or paper-only review leaves the current delivery approval in place. When the records leave multiple eligible revisions unresolved, [Needs reconciliation](#reconcile-current-approval) identifies the revisions for the workspace owner. Task bindings and saved approvals keep their original scope.

The viewer shows saved task and revision IDs using their existing spelling. Generated labels follow the [naming conventions](task-state.md#naming). History shows a Blueprint as `BLUEPRINT-<12 uppercase hex digits>` and a local infrastructure import as `LOCAL-1`, `LOCAL-2`, and so on. **Evidence** shows the full saved artifact path and proof. Saved revision links use the artifact path.

**WIP** marks the latest open draft in each roadmap stream, the latest plan per task when it is a draft, the latest Design revision per task that needs review or evidence verification, the current unfinished task’s architecture map, and the latest Terraform plan per stack that still needs review. Look for it beside the revision in history and in the selected map or Plan document header, including **Flows** where available.

In **Architecture**, **Blueprint** identifies the pre-edit map and **Passed** identifies a saved candidate with verified passing checks. Use **Gates** to see the human Quality decision and Git handoff. In **Snapshot**, expand **Changed files** above the code map to browse the selected candidate’s added, modified, and deleted files by folder. Select a linked file to open its map card and inspector. Changing revisions loads that revision’s frozen file tree. In **Compare**, a mapped file can be marked **Edited** when saved file content or mode differs across revisions.

### Reconcile current approval

Present the exact eligible revisions listed in the Review warning and ask the workspace owner which should be current. After an explicit choice, save a record in the JSON list at `.overdrive/evidence/review-approval-selections.json`, preserving entries for other groups. Set `tab` to `Roadmap`, `Plan`, `Design`, `Architecture`, or `Infrastructure`. Record the exact `group` from the warning, the chosen revision's workdir-relative `revision` path, the owner in `by`, and the decision reference in `reference`. Set `candidates` to the whole-file `{path, sha256}` proofs for every eligible revision named in the warning. Keep one selection per tab and group.

Refresh Review and verify the current badge. The selection resolves that exact set of eligible revisions. Changed evidence or a changed set requires a new decision if the group is still ambiguous. When an existing verified binding or numbered revision establishes the current approval, Review uses that evidence. Use the owning gate and checkpoint procedures for any change to execution authorization.

### Trace a task from requirements to delivery

Open **Traceability** and choose a roadmap revision, task, and plan revision. **Requirements & scopes** shows the task’s acceptance criteria and the inclusions and exclusions from that frozen roadmap. **Roadmap** opens the task card. **Plan** shows the saved scope, endpoint, and named test targets. **Design** shows the revision bound to the selected plan terms, its component checks, and any unmapped criteria.

**Codebase & infrastructure** opens saved maps and Terraform revisions linked to the approved plan. Code links use saved Design component mappings. Terraform links use the recorded workflow and candidate digest. A matching digest identifies evidence for the same saved candidate. The trace reports absent or unverifiable links so reviewers can see where the evidence ends. Use **Open delivery trace** from linked review pages to return to the corresponding selection. The URL stores the roadmap artifact path, task ID, and workflow path as `#traceability?roadmap=<encoded-path>&task=<encoded-id>&plan=<encoded-path>`.

### Trace code to requirements

Select an Architecture card and open **Traceability** to follow it to its mapped System Design components in the exact revision bound to the plan. The inspector shows linked roadmap criteria, Quality rules, and planned test IDs alongside the roadmap's included and excluded scope and the approved plan paths. Use the links to open the Design component, roadmap task, or plan scope. Files can inherit their owning component's mappings. Missing or unverifiable evidence shows up as a gap. [Author mappings in the architecture input](../subskills/overdrive-review/references/architecture.md#map-input)

To share the selected trace, use `#architecture?revision=<encoded-evidence-path>&node=<encoded-node-id>&inspector=traceability`. To open a Design component, use `#design?revision=<encoded-evidence-path>&node=<encoded-node-id>`. Append `&inspector=traceability` to open the Design revision's trace list.

## Plan Review

Save the draft workflow record and compute the [plan and terms digests](workflow-evidence.md#plan-approval). Refresh the shared page after each draft update. Open the Plan tab and verify the draft version and full digests in **Evidence**. Link the exact workflow record in the browser, for example `#plan?revision=.overdrive%2Fevidence%2Fworkflow%2FT1-P2.json`.

Start in **Document** for the formatted plan and use **Contents** to jump between sections. **Source** shows the text rendered from the verified plan source. **Compare** formats both saved versions of the same task. Walk the reviewer through the plan, **Scope**, **Gates**, and **Test cases**. Present the exact draft and request the human's decision. If the proof fails, keep Approve open and record the blocker. [Plan approval](workflow-evidence.md#plan-approval)

The Plan tab uses the same JSON plan proof as the gate. For older Markdown proofs with section markers, the offline page embeds the proved section. Review plan text, paths, and verifier commands before sharing the generated page.

## Task checkpoints

Use the [checkpoint writer](task-state.md#record-a-checkpoint) to update `.overdrive/tasks/<task-id>.json`. The viewer also reads older `overdrive-checkpoint` blocks when a task has no JSON checkpoint.

```overdrive-checkpoint
{
  "schemaVersion": 3,
  "stage": "quality",
  "status": "blocked",
  "owner": "Delivery owner",
  "next": "Rerun the required export check",
  "blocker": "The export check failed",
  "recovery": {"stage": "implementation", "rule": "CSV-RANGE", "condition": "Owner confirms scoped recovery"},
  "workflow": ".overdrive/evidence/workflow/T1.json"
}
```

Use `groom`, `grind`, `plan`, `implementation`, `review`, `quality`, `handoff`, or `done` for `stage` and `pending`, `in-progress`, `blocked`, `paused`, or `done` for `status`. A readiness decision can hold `grind` with `groom` as the recovery stage. Add the exact candidate digest in `candidate` when available. Set `checks` to the saved check receipt if its path differs from the standard location next to the workflow receipt.

In Groom and Grind, `roadmapDraft` holds the whole-file proof of the frozen working snapshot. Use `roadmap` for the accepted revision. Overview's **Needs review** shows delivery roadmap drafts that pass the readiness check. Paper-only snapshots remain available in Roadmap history and keep their open decisions visible.

Use `done` in both fields after verifying the delivery receipt. Record `workflow`, `candidate`, and the worktree-relative `handoff` receipt path in that checkpoint. Save `commit` as soon as the Git candidate exists and use `handoff / pending` while hosted checks are running. Give every hold an `owner`, `next`, `blocker`, and structured `recovery`. Older checkpoints remain readable and their unverified completion claims appear for reconciliation.

Use the whole-file acceptance proof returned by `roadmap-accept` in `roadmap` when the task adopts that roadmap. An approved receipt for an earlier roadmap stays associated with its historical evidence. Live authorization requires a receipt matching the bound roadmap and respects holds at every stage. Save the whole-file `findings` proof with the reviewed candidate. [Candidate findings evidence](workflow-evidence.md#record-candidate-findings)

Link the human Quality decision as a whole-file `qualityDecision` proof. The proved JSON contains `task`, `workflow`, `candidate`, `planSha256`, `termsSha256`, `outcome` (`approved` or `changes-requested`), `by`, and `reference`. The viewer reports check verification, the human decision, and Git handoff. The verifier blocks Quality and handoff on a current request for changes. [Quality verification](workflow-evidence.md#candidate-and-quality)

Link an optional `contextDispatch` whole-file proof from `.overdrive/evidence/context/`. Status shows the saved route, role, and observed model when available. Keep the receipt body limited to dispatch metadata. [Context dispatch evidence](worker-context.md#save-dispatch-evidence)

## Refresh the review page

Send `$overdrive review refresh` to rebuild `.overdrive/review/index.html` in an existing workspace. Agents can also run the CLI directly after recording a checkpoint or new approval, design, Quality, or handoff evidence. The standard checks path is `.overdrive/evidence/workflow/<receipt-name>-checks.json` beside `<receipt-name>.json`. The handoff receipt in the same directory links the exact workflow and checks paths.

```shell
node "<installed-overdrive>/scripts/workspace-review.mjs" refresh --json
```

Replace `<installed-overdrive>` with the absolute path of the package loaded by the active harness. Run from the workspace root or add `--workdir /path/to/workspace`. `--json` returns the generated `path`, the full `warningCount`, and up to ten `warnings`. Open Overview for the full list. Omit `--json` for plain path output. A failed refresh exits nonzero.

The CLI writes the generated review page from existing records. For a gate decision, use the owning evidence recorder before refreshing. Reload an open offline page or local preview to see the update. Keep `.overdrive/review/` out of Git. Publish or archive the independent evidence according to the workspace's existing rules. Share only a sanitized review page if the recorded evidence contains sensitive text.

After updating the installed skill, use [`$overdrive migrate`](../subskills/overdrive-migrate/SKILL.md#upgrade-the-workspace) to update storage rules and rebuild the shared page together.

### Update review records

Use the write commands from their owning workflow stage. Each takes a worktree-relative JSON request and refreshes the shared page after a successful write.

| Command | Input and result |
|---|---|
| `update roadmap STREAM ROUND INPUT.json` | [Roadmap model](../subskills/overdrive-review/references/roadmap.md#viewer-input). Returns the frozen source and artifact proofs and the exact revision link. |
| `update plan INPUT.json` | [Plan document and draft terms](workflow-evidence.md#plan-approval). Returns the workflow path, plan source proof, terms digest, and exact revision link. |
| `update checkpoint TASK INPUT.json` | [Checkpoint and expected prior digest](task-state.md#record-a-checkpoint). Returns the saved checkpoint, digest, and the report path at Handoff and Done. |

Invoke each as `node "<installed-overdrive>/scripts/workspace-review.mjs" update …`. Record human decisions through the owning approval procedure.

### Review UI guardrails

Run the [refresh helper](#refresh-the-review-page) and share the exact tab and revision before requesting a decision. The helpers verify the published evidence. The designated human still makes the decision through the owning gate.

| Boundary | Evidence required in the shared page |
|---|---|
| New Roadmap acceptance | The exact frozen Roadmap round and artifact digest. |
| New Design decision | The exact frozen Design revision and artifact digest. |
| Schema 5 Approve, activation, and implementation exit | The exact Plan text and terms, accepted Roadmap, any Design revision bound to the plan, and the Blueprint once recorded. The edit hook uses the same approval check. |
| Schema 5 pre-commit and Quality | The exact candidate Architecture revision and current checkpoint. Save the candidate digest, checks path, findings, and any decision, then refresh after those inputs change. Pass the checkpoint's checks path or the default sibling receipt to the gate. |

If a gate reports a missing or stale view, refresh and reopen the revision it names. Saved historical handoffs and older workflow receipts remain verifiable through their original evidence.

### Follow Git changes live

From the worktree you want to watch, resolve the installed package path and start the local preview.

```shell
node "<installed-overdrive>/scripts/workspace-review.mjs" --serve
```

Open the printed local URL and select **Changes** or **Overview**. Those tabs update from Git while visible. In **Changes**, expand a file to see its staged diff against `HEAD`, its unstaged diff against the index, or the contents of a new untracked text file. Conflicted paths show Git's combined diff when available. Use **Refresh diff** to reread an open file after editing it. The preview preserves folder and file expansion when the change list updates.

The preview serves diffs on demand over loopback for paths in the current change list. Large or non-text diffs show a summary or a preview limit. The saved HTML opens offline with the captured list of paths and statuses. Use Architecture to inspect the frozen changes for a specific candidate. Stop the preview with `Ctrl+C`.

### Checkpoint consistency

Save the required evidence, verify it, update the checkpoint, then refresh the review. During refresh, the helper compares saved task records with their linked receipts and includes any mismatch in Overview warnings with its path and owner. An exact verified handoff saved before the checkpoint advanced is reported for reconciliation. The checkpoint stays at its recorded stage until the agent verifies the receipt and saves the update during authorized work.

`$overdrive status <task>` compares that task's saved checkpoint, linked receipts, and proved inputs with their fingerprint embedded in the generated review. For a linked Design revision, it checks the Design source as well as the snapshot and any decision proof. `reviewSync` reports `current`, `stale`, `missing`, or `unverified`. `current` means the page reflects those saved records, including any outstanding evidence warnings. Refresh and reload after a stale or missing page. Use the normal Git candidate checks for worktree edits.

## Save infrastructure history

From the active workdir, run the recorder with the stack and environment identifier, a revision, and at least one source. It accepts a Terraform v4 state file or state JSON export, a plan exported with `terraform show -json`, or the parsed AST format accepted by the browser import.

```shell
node "<installed-overdrive>/scripts/infrastructure-evidence.mjs" \
  --stack reports-staging --revision I1 \
  --state .overdrive/scratch/state.json --plan .overdrive/scratch/plan.json --ast .overdrive/scratch/ast.json
```

The recorder freezes `.overdrive/evidence/infrastructure-review/reports-staging/I1.json` and refreshes the workspace page. Saved revisions show source names, resource provenance, actions, dependencies, check results, and Terraform's `complete` and `applyable` flags when present. Overview surfaces incomplete plans and unknown Terraform checks. Raw Terraform documents, values, and problem messages stay out of the saved evidence. Use Compare for saved summaries from the same stack. Redacted string-keyed and deposed instance numbers are assigned independently in each revision. Review source basenames, resource labels, and relative AST paths before sharing saved summaries.

When this revision reviews an approved delivery, append `--workflow .overdrive/evidence/workflow/T1.json` to bind the plan summary to the current verified worktree candidate. Add `--commit <full-id>` to bind a committed candidate. The Gates and Tests panels show applicable workflow evidence alongside plan-time Terraform results. Refresh after recording the Quality decision to display the outcome for that candidate.

## Prepare the system design review

Use this procedure when grooming identifies a material change to system boundaries, shared interfaces, data ownership, deployment topology, or reliability. Use the existing roadmap Approve rule when the workspace owner requires a formal Design decision.

1. **Lead with the decision.** In the design source, link the exact governing roadmap revision and task. State the outcome, scope, relevant constraints, and the decision the reviewer needs to make. Explain the simplest viable design that fits the existing architecture. Describe another option and its tradeoff when that choice matters.
2. **Trace the affected paths.** Build the high-level map around the components that matter to the decision. Save named flows for the main user journey and any failure or recovery paths that affect acceptance. At each changed boundary, show the interface, relevant data and ownership, and applicable error or retry behavior. Include screen states and service contracts when they clarify those paths.
3. **Record assumptions and targets.** Include expected workload, data volume, latency, or reliability only where they affect a design choice. Cite a requirement or observed baseline where available. Label estimates and unknowns, and give material unknowns an owner and a way to resolve them. Link each agreed measurable target to its declared Quality rule, workload or other measurement conditions, and verifier. Route a change to the target or measurement back to Roadmap Review.
4. **Link design to delivery.** For each material behavior or contract change, connect the exact roadmap criterion to a saved node check, its governing Quality rule, and the intended cases or scenarios. Assign stable test IDs during design and bind those same IDs in the plan before Approve. Use a declared Quality rule with a matching named test target. When rollout, rollback, or monitoring affects the design, state the affected environment, the evidence that would trigger action, and the owner. Follow the authorized endpoint for delivery.
5. **Present the exact evidence.** Open the saved revision at **Design**, walk the relevant contracts and open decisions, and name the next action and its owner. Use [Design snapshots](#design-snapshots) to freeze the reviewed content and record any required decision.

For a CSV date-range correction, trace **preview count** and **CSV export** through the same normalized region and inclusive UTC date range. Show where invalid ranges are rejected and how omission preserves the existing region-only query. Link the shared selection rule to checks for boundary dates, omitted and invalid ranges, and preview/export parity. A 1,200-row correctness fixture establishes expected row selection for that dataset. A throughput target needs a stated workload, conditions, and its own verifier.

## Design snapshots

Prepare a scratch JSON with `title`, a `summary` that leads with the review decision and scope, and `sourceProof` from the [proof helper](workflow-evidence.md#roadmap-review-and-approve). Point the proof at the durable, revision-specific design source and preserve earlier sources. Set `roadmapArtifact` to the exact frozen governing roadmap. The recorder saves its digest and the Design tab shows its declared rules. Use `system` for the high-level map and include `frontend` and `backend` when their details help the review. Each has `nodes` and optional `edges` and `decisions`. Nodes have `id`, `name`, `summary`, and acceptance `checks`. Each edge supplies `from`, `to`, and `label` within its section. Open decisions have `question`, `owner`, and optional `rationale`.

- **Frontend** nodes add a `preview` with `message` and `action` for a screen state.
- **Backend** nodes add a plain-text `contract` field map for a service or API step.
- **System Design** nodes represent components such as clients, services, data stores, queues, and external systems. Use directed edges to label what crosses each boundary. Add a plain-text `details` field map for relevant facts such as `Boundary`, `Data ownership`, `Failure mode`, `Recovery`, and `Tradeoff`. Use acceptance checks for verifiable behavior and decisions for unresolved design choices.

Use **System Design** when a change spans system boundaries or changes data ownership, deployment topology, or reliability behavior. Add an optional plain-text `contract` field map to a `system.edges` entry to describe the data exchanged across that connection. Record the interface or protocol, payload or request and response, and relevant error, ordering, or retry behavior. For example, a queue edge can describe `Interface` as `export.requested.v1`, `Message` as `jobId: UUID, region: string`, and `Delivery` as `At least once. Deduplicate by jobId.`

- Save named paths in `system.flows`. Each item has a unique `name` and `steps` in execution order, for example `{"name":"Generate CSV","steps":["dashboard","api","queue","worker"]}`. Every consecutive pair must have a saved directed connection. If a pair has multiple connections, add a `via` array containing one exact connection label per transition.
- Save trace rows in top-level `traceability`. Each row includes `criterion` (exact task acceptance text), `node` (system node ID), `check` (one of that node's saved checks), and `qualityRule` (an applicable roadmap rule with named test targets). Use `testCases`, `testScenarios`, or both for stable planned IDs. The recorder verifies the roadmap and design references. Approve verifies the IDs against their matching `cases.ids` or `scenarios.ids` group under `quality.testTargets[qualityRule]` in the plan.
- Include `testSuites` to present the [planned suite design](test-design.md#design-the-repository-suites). Each suite has `id`, `name`, `layer`, `verifier`, optional shared `setup`, and at least one item in `scenarios` or `cases`. Each item has `id`, `name`, `action`, `expected`, and optional `setup`. A scenario can list related case IDs in `cases`. Reuse the plan's test IDs and list the happy path first. The inspector shows linked criteria and Quality rules when the revision's traceability uses the same IDs.
- Add a `types` list to a case or scenario to show badges for `unit`, `integration`, `regression`, or `e2e`. For example, `["integration", "regression"]` identifies an integration test that protects existing behavior. An explicit execution type takes precedence over the suite's layer. A test marked only `regression` also inherits the type from a recognized suite layer. The suite header shows the types used by its cases and scenarios.

From either connected component, expand **Connections → Data contract** in the inspector. **Design details** holds screens and service contracts. **Traceability** shows saved links and lists roadmap criteria without a link. **Test suite** shows counts, setup, verifiers, and the actions and expected results for each planned scenario and case. **Decisions** brings together open questions from the whole revision. **Flows** plays the saved paths with their connection labels. Revisions without named paths show component review order. **Compare → Evidence → Revision field changes** includes changes to supporting details, flows, traceability, and suites. Older revisions with screen or service evidence use those saved items as their map. Link a specific revision with `#design?revision=<encoded-evidence-path>` and append `&inspector=suites` to open the suite view. Existing links with `track=frontend` or `track=backend` open the matching details group when available.

```shell
node "<installed-overdrive>/scripts/design-evidence.mjs" record T1 D1 .overdrive/scratch/design.json
node "<installed-overdrive>/scripts/workflow.mjs" proof .overdrive/evidence/design-review/T1/D1.json
```

Present the Design revision and its exact SHA-256. After the review, prepare a JSON with that digest as `designSha256`, `outcome` set to `approved` or `changes-requested`, and the reviewer's `by` and decision `reference`. Save it with the recorder and link the frozen design and decision from the task record. The recorder enforces the reviewer declared for that task. **Gates** shows the recorded decision separately from its verification. **Approved** requires a verified source and the designated reviewer on the accepted governing roadmap. Advisory approvals show **Decision recorded**.

```shell
node "<installed-overdrive>/scripts/design-evidence.mjs" decide T1 D1 .overdrive/scratch/design-decision.json
```

The recorder preserves each stored revision and decision. For `T1` and `D1`, the decision is stored at `.overdrive/evidence/design-review/T1/decisions/D1.json`. Use a distinct revision for each changed design. Older hand-written snapshots remain visible as legacy evidence.
