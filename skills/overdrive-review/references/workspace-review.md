# Hamon Overdrive Review

Open `.overdrive/review/index.html` from the active workdir to start on Overview. The offline page also contains Roadmap, Plan, Design, Architecture, Infrastructure, Traceability, and Changes. Share the tab and exact revision under review. For a saved review, use `#roadmap`, `#plan`, `#design`, `#architecture`, or `#infrastructure` followed by `?revision=` and the URL-encoded workspace-relative evidence path.

## Theme

Open the icon at the right side of the header to choose a theme. The menu marks the current choice with a checkmark. **System default** follows the device and uses a monitor icon. **Light** uses a sun and **Dark** uses a moon. Your browser remembers the choice when local storage is available. Select **System default** to clear the override.

## Review tabs

- **Overview** shows the current task, a horizontally scrolling **Needs review** queue, and paginated **Open decisions & issues**. Each roadmap stream contributes its latest open draft, the governing revision when bound, or its latest accepted revision. An active guardrail selects its task. Otherwise, the page selects a sole unfinished checkpoint and follows its verified roadmap binding. Within an unbound stream, revisions use `R<number>` or recorded dates. Ambiguous selection appears as a warning.
- **Roadmap and Architecture** load the frozen artifacts under `.overdrive/evidence/roadmap-review/` and `.overdrive/evidence/architecture-review/`. Record [roadmap acceptance](../../overdrive/references/approval-evidence.md#roadmap-review-and-approve) to show the exact accepted round before planning. Earlier draft rounds stay in history and leave the review queue. Architecture history includes [pre-edit implementation maps](architecture.md#build-the-implementation-map) and candidate snapshots. Apply the gates with the workflow receipt and candidate evidence.
- **Plan** shows the proved text, scope, endpoint, and planned checks. **Gates** shows the saved Approve decision and current delivery readiness separately. A checkpoint pause, stale approval, missing prerequisite, or paper-only hold can block a previously approved plan. [Plan Review](plan-review.md#plan-review)
- **Design** opens one high-level **System Design** map with data contracts, named flows, supporting screens and service contracts, traceability, and test suites. [Design snapshots](design-snapshots.md#design-snapshots)
- **Infrastructure** combines Terraform state, plan, and parsed IaC AST when supplied. Resource context uses state first, plan second, and AST third. The plan supplies proposed actions and readiness. Use browser imports for the current session or [save a sanitized revision](recipes/terraform-evidence.md#save-infrastructure-history) for history.
- **Traceability** shows the delivery evidence for a selected task and its exact roadmap and plan revisions. [Delivery trace](#trace-a-task-from-requirements-to-delivery)
- **Changes** groups staged, unstaged, untracked, and conflicted paths in an expandable folder tree. Folder counts include nested files. File rows show status and the previous path for a rename. The worktree view excludes ignored files and `.overdrive/`. From Overview, select **View changes**. Use the [live review](#follow-git-changes-live) to follow Git updates or refresh the saved page for an updated snapshot.

Each map header shows the selected revision’s progression, including review status, Quality, Git handoff, or Terraform plan readiness where available. The pill stays visible in **Flows**. Select a map card to open its inspector. Drag the canvas to pan, use **Zoom in** or **Zoom out**, and use **Fit map** to see the full graph. From the focused canvas, arrow keys pan, plus and minus zoom, and Home fits the map. Use **Compare** to inspect saved revisions from the same review group.

**Flows** plays the walkthrough on the selected snapshot map. The current and next mapped steps are highlighted alongside their saved connections. Other map cards stay visible and selectable. Select any card on the route to jump to its step, or select a card outside the route to inspect it while preserving playback progress. A step without a recorded connection is shown as the next item in review order. Gate and evidence steps open their respective inspector views.

In **Compare**, pick a baseline with **Compare with**. The Snapshot canvas shows **Added**, **Edited**, and **Deleted** cards and highlights their changed connections. Unchanged cards stay in place for context. Select a deleted card to read the baseline evidence. Select an edited card and expand **Previous details** to review its earlier fields and connections. Open **Evidence → Revision field changes** for changes to revision-level fields such as roadmap scope, gate rules, or Terraform plan summaries.

## Save a changed revision

Each new saved revision must change the reviewable content or governing evidence compared with the latest revision of the same roadmap stream, task, or infrastructure stack. The recorder reuses the existing artifact for metadata-only updates and reports **No material changes. Reused** with the saved path. Use the returned path for the review link, any checkpoint binding, and any decision that is still due.

Scope, acceptance criteria, test or gate terms, design contracts, candidate file proofs, and archived infrastructure evidence can justify a revision. Paper-only promotion changes readiness and must carry the required proof. Reverting to an older design or roadmap creates a revision when it differs from the latest saved one. Record human decisions against the exact artifact reviewed. Refresh the generated page for display fixes.

Infrastructure comparisons use the sanitized record. Raw Terraform values stay in the source files and do not affect whether the saved review metadata changed. Compare can still show no changes for historical duplicates or when you select any earlier revision with equivalent content.

## History and approvals

History groups revisions by roadmap stream, task ID, or infrastructure stack. Always pin groups containing a **WIP** card at the top of every History and Revisions panel, and pin **WIP** cards first within each group. Within each priority, groups remain newest first by the date of their latest revision. Standard roadmap and plan revisions follow version order. Dated custom roadmap versions and Design, Architecture, and Infrastructure snapshots follow their recorded dates. Plan dates use the workflow receipt's last-modified timestamp. History sits beside the map on wide screens and above it on narrower screens. WIP groups open when you enter the tab, and the selected group opens automatically. A checkmark identifies the selected revision. Dates use the browser's locale. Select any revision to open its map in **Snapshot**, or its **Document** in the Plan tab.

Each history group shows at most one current approval. Numbered Roadmap and Design histories use the highest verified acceptance or approval. A Plan checkpoint's verified receipt takes precedence over version order. A custom Design history can use the exact approved Plan's Design proof. Architecture and Infrastructure require verified final Quality and use exact candidate and checkpoint bindings to resolve multiple verified revisions. Git candidates require evidence for the commit. Earlier verified decisions stay visible in history and in their Evidence or Gates. A draft or paper-only review leaves the current delivery approval in place. When the records leave multiple eligible revisions unresolved, [Needs reconciliation](#reconcile-current-approval) identifies the revisions for the workspace owner. Task bindings and saved approvals keep their original scope.

The viewer shows saved task and revision IDs using their existing spelling. Generated labels follow the [naming conventions](../../overdrive/references/task-state.md#naming). History shows a Blueprint as `BLUEPRINT-<12 uppercase hex digits>` and a local infrastructure import as `LOCAL-1`, `LOCAL-2`, and so on. **Evidence** shows the full saved artifact path and proof. Saved revision links use the artifact path.

**WIP** marks the latest open draft in each roadmap stream, the latest plan per task when it is a draft, the latest Design revision per task that needs review or evidence verification, the current unfinished task’s architecture map, and the latest Terraform plan per stack that still needs review. Look for it beside the revision in history and in the selected map or Plan document header, including **Flows** where available.

In **Architecture**, **Blueprint** identifies the pre-edit map and **Passed** identifies a saved candidate with verified passing checks. Use **Gates** to see the human Quality decision and Git handoff. In **Snapshot**, expand **Changed files** above the code map to browse the selected candidate’s added, modified, and deleted files by folder. Select a linked file to open its map card and inspector. Changing revisions loads that revision’s frozen file tree. In **Compare**, a mapped file can be marked **Edited** when saved file content or mode differs across revisions.

### Reconcile current approval

Present the exact eligible revisions listed in the Review warning and ask the workspace owner which should be current. After an explicit choice, save a record in the JSON list at `.overdrive/evidence/review-approval-selections.json`, preserving entries for other groups. Set `tab` to `Roadmap`, `Plan`, `Design`, `Architecture`, or `Infrastructure`. Record the exact `group` from the warning, the chosen revision's workdir-relative `revision` path, the owner in `by`, and the decision reference in `reference`. Set `candidates` to the whole-file `{path, sha256}` proofs for every eligible revision named in the warning. Keep one selection per tab and group.

Refresh Review and verify the current badge. The selection resolves that exact set of eligible revisions. Changed evidence or a changed set requires a new decision if the group is still ambiguous. When an existing verified binding or numbered revision establishes the current approval, Review uses that evidence. Use the owning gate and checkpoint procedures for any change to execution authorization.

### Trace a task from requirements to delivery

Open **Traceability** and choose a roadmap revision, task, and plan revision. **Requirements & scopes** shows the task’s acceptance criteria and the inclusions and exclusions from that frozen roadmap. **Roadmap** opens the task card. **Plan** shows the saved scope, endpoint, and named test targets. **Design** shows the revision bound to the selected plan terms, its component checks, and any unmapped criteria.

**Codebase & infrastructure** opens saved maps and Terraform revisions linked to the approved plan. Code links use saved Design component mappings. Terraform links use the recorded workflow and candidate digest. A matching digest identifies evidence for the same saved candidate. The trace reports absent or unverifiable links so reviewers can see where the evidence ends. Use **Open delivery trace** from linked review pages to return to the corresponding selection. The URL stores the roadmap artifact path, task ID, and workflow path as `#traceability?roadmap=<encoded-path>&task=<encoded-id>&plan=<encoded-path>`.

### Trace code to requirements

Select an Architecture card and open **Traceability** to follow it to its mapped System Design components in the exact revision bound to the plan. The inspector shows linked roadmap criteria, Quality rules, and planned test IDs alongside the roadmap's included and excluded scope and the approved plan paths. Use the links to open the Design component, roadmap task, or plan scope. Files can inherit their owning component's mappings. Missing or unverifiable evidence shows up as a gap. [Author mappings in the architecture input](architecture.md#map-input)

To share the selected trace, use `#architecture?revision=<encoded-evidence-path>&node=<encoded-node-id>&inspector=traceability`. To open a Design component, use `#design?revision=<encoded-evidence-path>&node=<encoded-node-id>`. Append `&inspector=traceability` to open the Design revision's trace list.

### Follow Git changes live

From the worktree you want to watch, resolve the installed package path and start the local preview.

```shell
node "<installed-overdrive>/scripts/workspace-review.mjs" --serve
```

Open the printed local URL and select **Changes** or **Overview**. Those tabs update from Git while visible. In **Changes**, expand a file to see its staged diff against `HEAD`, its unstaged diff against the index, or the contents of a new untracked text file. Conflicted paths show Git's combined diff when available. Use **Refresh diff** to reread an open file after editing it. The preview preserves folder and file expansion when the change list updates.

The preview serves diffs on demand over loopback for paths in the current change list. Large or non-text diffs show a summary or a preview limit. The saved HTML opens offline with the captured list of paths and statuses. Use Architecture to inspect the frozen changes for a specific candidate. Stop the preview with `Ctrl+C`.
