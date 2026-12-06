# Roadmap and plan approval evidence

Run the Node.js helper from the project or Git worktree root. Replace `<installed-overdrive>` with the absolute path of the package loaded by the active harness.

~~~shell
workflow="<installed-overdrive>/scripts/workflow.mjs"
~~~

Keep one workflow record per plan version under `.overdrive/evidence/workflow/`. Update the draft in place and leave `plan.approval` unset until the human approves. Preserve earlier receipts and digests. `terms` requires `schemaVersion: 5` for new and revised terms and can reverify the existing digest of an already approved older receipt. Use `approval <workflow> --historical` to inspect an earlier receipt. Schema 5 adds the [Review UI guardrails](review-cli.md#review-ui-guardrails) to the findings requirement from schema 4. [Draft and approved versions](task-state.md#draft-and-approved-versions)

## Roadmap review and Approve

### Roadmap acceptance

Request acceptance only for an exact roadmap ready for its next stage. For delivery, use the exact promotion ready for Plan. Keep coarse or decision-blocked snapshots in `roadmapDraft` and use focused questions to resolve their blockers. [Roadmap Review](roadmap-rules.md#roadmap-review)

1. [Publish the roadmap JSON](../../overdrive-review/references/roadmap.md#build-the-interactive-snapshot). Present the frozen snapshot and its returned source and artifact digests. Existing Markdown proofs still bind the exact saved section or whole file.
2. After explicit acceptance, write `by`, `reference`, `sha256` (source digest), and `artifactSha256` to a decision JSON under scratch. Record the acceptance before planning.

   ~~~shell
   node "$workflow" roadmap-accept .overdrive/evidence/roadmap-review/reports/R1-draft-2/index.html .overdrive/scratch/R1-decision.json
   ~~~

   The helper validates both digests and compares the snapshot with its canonical source. It freezes one acceptance per roadmap version and stream and refreshes the shared page. Use the returned `roadmap` object in plan records. Add the returned `acceptance` proof to the checkpoint of each adopting task. For an amendment, retain the prior workflow and hold each affected task at its saved stage while it waits for new approval. [Stage transitions](task-state.md#stage-transitions)

### Plan approval

1. Inspect any required hook in the executing harness. Supply `trusted`, `untrusted`, `unavailable`, or `unknown` for observed trust. The readiness result covers Git, the bundled map builder, and guardrail paths. Build the map after Approve.

   ~~~shell
   node "$workflow" status trusted
   ~~~

2. Write the scope as a JSON array of worktree-relative files or directories. Capture `inventory` before presenting the plan. Declare test and production paths, using empty lists where inapplicable. Classify other approved changes as `nonCodePaths`. Declare each required Quality verifier and attach verified handoff proofs for roadmap dependencies. Capture includes Git-visible tracked and untracked files. An empty Git history yields a null base. Initialize Git before proposing a Git handoff.

   ~~~shell
   node "$workflow" capture .overdrive/scratch/T1-scope.json > .overdrive/scratch/T1-inventory.json
   ~~~

   Insert the captured inventory into the draft record. When a [Design snapshot](../../overdrive-review/references/design-snapshots.md#design-snapshots) includes structured traceability or needs approval under an applicable `designApproval: true` rule, add its whole-file proof in `plan.design.artifact`. For a required decision, add the approved `plan.design.decision` proof and confirm the exact revision and the rule's `decider`. Include every traced case or scenario ID under its cited Quality rule.

3. Save `{expected, document, record}` in scratch. `expected` is `null` for a new plan version or the current workflow file SHA-256 for a draft update. `document` is an array of `{heading, body}` sections for the Plan tab. Use the workflow fields below for `record`, omitting `plan.source` and `plan.approval`. Publish the draft and present the returned link, source digest, and terms digest.

   ~~~shell
   node "<installed-overdrive>/scripts/workspace-review.mjs" update plan .overdrive/scratch/T1-plan.json
   ~~~

4. After explicit approval, record a decision JSON with `by`, `reference`, `sha256` (plan source digest), `roadmapSha256`, and `termsSha256`. Use the workflow path returned by the draft CLI. Bind the checkpoint to the approved record and clear the resolved planning blocker. Verify live approval before edits. Terms bind scope, inventory, endpoint, Quality, prerequisites, and the required Design proof. Use rule IDs for [scheduled checks](roadmap-rules.md#quality-gate-metrics).

   ~~~shell
   node "$workflow" plan-approve .overdrive/evidence/workflow/T1.json .overdrive/scratch/T1-plan-decision.json
   node "$workflow" approval .overdrive/evidence/workflow/T1.json > .overdrive/scratch/T1-approval.json
   ~~~

The receipt uses these fields. Each proof is the JSON object printed by proof. The reviewer and reference fields identify the decision owner and durable source of the explicit decision.

| Field | Content |
|---|---|
| schemaVersion | `5` for new or revised terms |
| task | Stable task ID |
| roadmap | id, source proof, artifact proof for the whole HTML, and approval with by, reference, sha256 for the source, and artifactSha256 |
| plan | id, source proof, scope array, endpoint, endpointKind, optional `paperOnly` boolean bound to the terms, optional adoptPreexisting and carryForwardPrerequisites arrays, `design.artifact` for a linked Design with traceability or required approval, `design.decision` when the roadmap requires it, and approval with by, reference, sha256 for the plan, roadmapSha256, and termsSha256 |
| inventory | Unchanged output of capture for plan.scope |
| quality | Required `checks`, matching `verifiers` (`command`, `job`, or `reviewer`), `testPaths`, and `productionPaths`. Add `nonCodePaths`, standing `policy` proof, or `allowLegacyDisposition` where applicable. Record [RED and named test targets](../../overdrive-implement/references/test-results.md#record-named-test-results). Set `decisionBy` if the roadmap requires a final human Quality decision. |
| prerequisites | Map from each required task ID to a whole-file proof of its handoff receipt |
| red, test_corrections | Saved test-first and correction evidence, as described below |
| architecture | Whole-file proofs for `implementation` and `candidate`, saved at their owning stages |
| legacy | Optional adoption status and disposition described below |

Use endpointKind `worktree` for an uncommitted handoff or `commit` for a local commit. For a hosted endpoint, choose `push`, `pull-request`, or `merge` and set endpoint to the repository's HTTPS URL followed by the agreed target ref, for example `https://github.com/example/project#refs/heads/main`. For an older hosted plan recorded as `commit`, review and approve the typed endpoint before relying on automated hosted completion checks.

If a task should absorb a user's earlier changes in an overlapping file, identify the changes in the plan and record its exact path in adoptPreexisting before approval. The candidate includes the adopted path's delta from the Git base. Without explicit adoption, the index and commit checks reject earlier changes even when the task changes the same path. Keep unrelated edits in their original worktree and isolate the approved work if needed.

When standing guardrail patterns apply, save a copy of the policy with the task evidence and put its whole-file proof in quality.policy. Current checks use the worktree's effective policy. Historical checks can use the approved snapshot even after that policy changes.

Verify dependencies from the same accepted roadmap revision. To reuse an earlier handoff after a roadmap revision, review that task's outcome and gate evidence against the revised requirements. If the human accepts reuse, include its exact handoff proof in prerequisites and list the task ID in plan.carryForwardPrerequisites for the new plan approval.

### Gate rule ownership

| Rule | Verification |
|---|---|
| Roadmap and plan approval, Design approval, scheduled checks, metric targets, named test counts, and final Quality reviewer | The helper checks the structured references, digests, values, and candidate bindings. The named human supplies decisions and the approved verifier supplies observations. |
| Project-specific Approve conditions, independent review, and failure or missing-evidence routes | The agent follows the roadmap rule and records its outcome or the named reviewer's decision. For an independent Quality review, bind the reviewer to a required check and save their candidate-bound observation. If the reviewer or decision is unavailable, follow the declared missing-evidence route. |
