# Workflow evidence

Run the Node.js helper from the project or Git worktree root. Replace `<installed-overdrive>` with the absolute path of the package loaded by the active harness.

~~~shell
workflow="<installed-overdrive>/scripts/workflow.mjs"
~~~

Keep one workflow record per plan version under `.overdrive/evidence/workflow/`. Update the draft in place and leave `plan.approval` unset until the human approves. Preserve earlier receipts and digests. `terms` requires `schemaVersion: 5` for new and revised terms and can reverify the existing digest of an already approved older receipt. Use `approval <workflow> --historical` to inspect an earlier receipt. Schema 5 adds the [Review UI guardrails](workspace-review.md#review-ui-guardrails) to the findings requirement from schema 4. [Draft and approved versions](task-state.md#draft-and-approved-versions)

## Roadmap review and Approve

### Roadmap acceptance

Request acceptance only for an exact roadmap ready for its next stage. For delivery, use the exact promotion ready for Plan. Keep coarse or decision-blocked snapshots in `roadmapDraft` and use focused questions to resolve their blockers. [Roadmap Review](grooming.md#roadmap-review)

1. Run the following command for the exact roadmap section under review. Use two unique markers around its content. Omit both markers to bind an immutable whole file. Keep approval and progress notes outside the hashed section. Refresh the proof after draft edits and preserve the approved section once accepted.

   ~~~shell
   node "$workflow" proof .overdrive/tasks/T1.md '<!-- roadmap:R1:start -->' '<!-- roadmap:R1:end -->'
   ~~~

2. Put one canonical `overdrive-roadmap` JSON block inside the proved section. Supply `{ "sourceProof": ... }` to the Roadmap Review builder, which derives the review model from that block. Present the exact frozen snapshot and digests. After explicit acceptance, write `by`, `reference`, `sha256` (source digest), and `artifactSha256` to the decision JSON under scratch. Record the acceptance before planning. [Canonical roadmap input](../subskills/overdrive-review/references/roadmap.md#viewer-input)

   ~~~shell
   node "$workflow" roadmap-accept .overdrive/evidence/roadmap-review/reports/R1-draft-2/index.html .overdrive/scratch/R1-decision.json
   ~~~

   The helper validates both digests and compares the frozen model with the canonical block. It freezes one acceptance per roadmap version and stream and refreshes the shared page. Use the returned `roadmap` object in plan records. Add the returned `acceptance` proof to the checkpoint of each adopting task. For an amendment, retain the prior workflow and hold each affected task at its saved stage while it waits for new approval. Earlier accepted roadmaps remain verifiable in their saved form. [Stage transitions](task-state.md#stage-transitions)

### Plan approval

1. Inspect any required hook in the executing harness. Supply `trusted`, `untrusted`, `unavailable`, or `unknown` for observed trust. The readiness result covers Git, the bundled map builder, and guardrail paths. Build the map after Approve.

   ~~~shell
   node "$workflow" status trusted
   ~~~

2. Write the scope as a JSON array of worktree-relative files or directories. Capture `inventory` before presenting the plan. Declare test and production paths, using empty lists where inapplicable. Classify other approved changes as `nonCodePaths`. Declare each required Quality verifier and attach verified handoff proofs for roadmap dependencies. Capture includes Git-visible tracked and untracked files. An empty Git history yields a null base. Initialize Git before proposing a Git handoff.

   ~~~shell
   node "$workflow" capture .overdrive/scratch/T1-scope.json > .overdrive/scratch/T1-inventory.json
   node "$workflow" proof .overdrive/tasks/T1.md '<!-- plan:P1:start -->' '<!-- plan:P1:end -->'
   node "$workflow" terms .overdrive/evidence/workflow/T1.json
   ~~~

   Insert the saved inventory into the draft record with a local script before running `terms`. When a [Design snapshot](workspace-review.md#design-snapshots) includes structured traceability or needs approval under an applicable `designApproval: true` rule, save its whole-file proof as `plan.design.artifact`. For a required decision, also save the approved `plan.design.decision` whole-file proof. The design must match this task and frozen roadmap. The required decision must match that exact revision and the rule's `decider`. The plan must include every traced case or scenario ID under the cited Quality rule. Inspect the relevant paths and use the draft record for full file hashes. When feedback changes the draft, refresh the affected inputs and recompute the plan and terms digests.

3. Present the plan and terms digests. Terms bind scope, inventory, endpoint, Quality, prerequisites, and allowed legacy disposition. They also bind a linked Design revision with structured traceability and any required Design decision to the frozen roadmap. Use rule IDs for [scheduled Quality checks](grooming.md#quality-gate-metrics). Implementation exit requires a `command` verifier. Test-first rules use RED and test-file protection evidence. After explicit approval, record `plan.approval`, bind the checkpoint's `workflow` to that receipt, and clear the resolved planning blocker. Run approval before edits. It verifies the roadmap binding, eligibility, and prerequisites.

   ~~~shell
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
| quality | Required `checks`, matching `verifiers` (`command`, `job`, or `reviewer`), `testPaths`, and `productionPaths`. Add `nonCodePaths`, standing `policy` proof, or `allowLegacyDisposition` where applicable. Record [RED and named test targets](test-design.md#record-named-test-results). Set `decisionBy` if the roadmap requires a final human Quality decision. |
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

## Save architecture evidence

After verifying the [pre-edit map](../subskills/overdrive-review/references/architecture.md#build-the-implementation-map), run `proof` on its frozen HTML and save it as `architecture.implementation` in the workflow receipt. For schema 3 and later, `approval` reports `implementationMap: true` when it matches the approved starting inventory. Required hooks check this before covered edits. Keep the map for the life of the approved plan.

After implementation exit, build and verify the [candidate review](../subskills/overdrive-review/references/architecture.md#prepare-the-architecture-review). Save the whole-file proof as `architecture.candidate` and refresh the shared page before advancing to Review. Update both if the candidate changes.

When the plan binds Design evidence, architecture cards can reference the saved System Design node IDs. The map builder checks those IDs against the bound Design and records its artifact proof with the Blueprint or candidate. The viewer uses that proof to [trace code to requirements](workspace-review.md#trace-code-to-requirements).

## Verify implementation exit

After GREEN, capture the current [candidate](#candidate-and-quality). Use the `implementationChecks` returned from `approval` to find the local verifiers required for this task. Run those approved commands and save their observations in the standard checks file. Then verify the worktree before candidate review.

For test-count targets, save [named outcomes](test-design.md#record-named-test-results) and report the observed numerator and approved denominator.

~~~shell
node "$workflow" implementation-exit .overdrive/evidence/workflow/T1.json .overdrive/evidence/workflow/T1-checks.json
~~~

The helper verifies approval, the required Blueprint, test integrity, and scheduled receipts against the worktree candidate. Omit the checks path when no local checks are scheduled. Keep failures in implementation. Reuse current local receipts at final Quality.

## Candidate and Quality

Use `candidate` for the task-owned diff against the approved starting inventory. The manifest lists changed paths, status, mode, base, and digest. Git-normalized candidate digests match across worktree, index, and commit. Recheck after interruptions or fixes. Use the same workflow receipt for architecture and test evidence.

~~~shell
node "$workflow" candidate .overdrive/evidence/workflow/T1.json > .overdrive/scratch/T1-candidate.json
node "$workflow" quality .overdrive/evidence/workflow/T1.json .overdrive/evidence/workflow/T1-checks.json worktree
~~~

Use the candidate digest and relevant changed paths for the current review. Keep the full manifest in the saved JSON.

The checks file contains entries with id, outcome, candidate, reference, and source. For each mandatory check, keep a proved JSON result that repeats those id, outcome, candidate, and reference values and records the actual observed result in result. Use outcome `passed` for a successful result. Also record the appropriate fields for its source.

| Result source | Additional fields in the proved JSON |
|---|---|
| Local command | command and exitCode equal to 0 |
| Hosted check | job with the approved job name, revision with the full tested commit ID, and an HTTPS check URL in reference |
| Human review | reviewer with the name of the person who reviewed the candidate |

For a scheduled rule with a structured `metric`, save `metric: {"value": 93, "unit": "ms"}` in the proved result. The helper checks the finite value, matching unit, and threshold at the scheduled gate, even when the verifier exits zero.

Match the command, job, or reviewer in the result to the approved verifiers entry. If the result includes base, use the actual verified base. Take an older text log or chat reference through review before replacing it with structured evidence. Record real verifier results and human decisions. A digest validates the saved evidence against its recorded contents, while the reviewer or provider establishes the actual outcome.

Record the current human decision in the [task checkpoint](workspace-review.md#task-checkpoints). A current `changes-requested` decision blocks Quality and handoff. If the approved terms specify `quality.decisionBy`, save approval from that reviewer for this exact candidate before proceeding.

### Record candidate findings

Save a findings JSON for the reviewed candidate. Include `task`, `workflow`, `candidate`, `planSha256`, `termsSha256`, and a `findings` list. Each finding has a unique `id`, a boolean `blocking`, a `disposition` of `open`, `fixed`, `disproved`, or `deferred`, and a `reference` to the evidence or deferred roadmap item. An empty list records a review with no findings. Save its whole-file proof as `findings` in the task checkpoint. Keep open blockers on the list and carry their IDs into review of a changed candidate until there is evidence for a resolved disposition.

Quality rejects a stale or unresolved findings proof. Mark blocked work in the checkpoint and clear the blocker after resolution. Copy the final findings proof into the handoff receipt.

For a commit or hosted endpoint, run `pre-commit` immediately before committing. It checks the staged candidate against the verified worktree, detects out-of-scope or unadopted changes, and verifies required non-hosted evidence. With a required hosted check, it lists the hosted checks and defers any required final Quality decision until their results are available. Otherwise it verifies any required decision before the commit. Record the authorized candidate commit's full ID and run final Quality on that commit.

~~~shell
node "$workflow" pre-commit .overdrive/evidence/workflow/T1.json .overdrive/evidence/workflow/T1-checks.json
node "$workflow" quality .overdrive/evidence/workflow/T1.json .overdrive/evidence/workflow/T1-checks.json commit '<full-commit-id>'
~~~

The commit check covers one direct child of the approved base or the first root commit. For integrations with a different tree or history, verify the integration under the approved review procedure.

## Verify a recorded handoff

Save a JSON handoff receipt after checking the endpoint. Include `workflow` and `checks` paths, the `candidate` digest, and the full `commit` if the endpoint requires one. Copy the candidate checkpoint's whole-file `findings` proof for schema 4 and later, and its `qualityDecision` proof when recorded. The human decision is required when the terms specify `decisionBy`. Verify the receipt before saving `done/done` with its path in `handoff`.

For a hosted endpoint, add endpoint as a proof of a saved JSON observation from the hosting service. Include kind, target, commit, candidate, reference, and state. Match target to the approved endpoint and reference to an HTTPS result in that repository. Record `published` for a push, `open` or `merged` for a pull request, or `merged` with a full mergeCommit ID for a merge. Capture the status from the authorized hosting interface. The helper validates the saved observation against the approved target and candidate.

For a merge, make the integration commit available in the local Git object database. When its tree matches the reviewed commit, the handoff reuses the candidate's checks. For a changed tree, `node "$workflow" merge-candidate <workflow> <reviewed-commit> <merge-commit>` reports the exact integration digest and base. When the approved task paths match, rerun the approved Quality checks on that merge revision. Record their results against the integration digest and add `integration.checks` as the whole-file proof of the check receipts. Add `integration.qualityDecision` for the integration digest when the approved plan requires that decision. Changes to approved task paths require an amendment and a newly reviewed candidate with the delivered tree. Keep the task at handoff and report any missing merge object or verification evidence.

~~~shell
node "$workflow" handoff .overdrive/evidence/workflow/T1-handoff.json
node "$workflow" proof .overdrive/evidence/workflow/T1-handoff.json
~~~

Use the full commit ID from the saved candidate in the handoff receipt. `handoff` can inspect history after a newer plan becomes current. Live completion and current prerequisites check the saved roadmap, plan, candidate, and hold. A prior-roadmap handoff needs the approved carry-forward route. An uncommitted handoff can be checked only while the original candidate is available in its worktree. For dependencies across worktrees, share the durable receipt and its evidence and use the recorded commit where the agreed endpoint permits it.

## Required guardrail mode

When the project has chosen mandatory hook enforcement, save its standing path policy in .overdrive/guardrail-policy.json. It contains required set to true, plus nonempty test_patterns and production_patterns arrays. Configure and trust the correct harness adapter. Run activate after plan approval and before test edits. Run release when switching or handing off a task. A worktree in required mode blocks covered edits while idle and supports one active task at a time.

~~~shell
node "$workflow" activate .overdrive/evidence/workflow/T1.json
node "$workflow" release .overdrive/evidence/workflow/T1.json
~~~

On a covered edit, the hook verifies approved revisions and scope. With schema 3 and later, save the [Blueprint proof](#save-architecture-evidence) before editing tests or production files. For RED, save an observation JSON with `command`, `base`, `outcome: "failed"`, the nonzero `exitCode`, and `result` describing the observed assertion failure. Record `plan`, `planSha256`, `termsSha256`, `command`, `evidence`, and the observation's `source` proof in `red`. Put the current `red` record in both the durable workflow receipt and the active `guardrail.json` before a covered production edit. On reactivation, the helper restores recorded RED bound to the same approval and the hook rechecks it and its witnesses on covered edits.

Run `capture` on the witness paths. Copy each file’s `sha256` into `test_sha256` and `blob` into `test_blobs` in both RED files. Worktree and index checks verify local bytes. Commit checks use the Git blob. Under schema 3 and later, add the [approved assertion and observed failure](test-design.md#record-named-test-results). If the witnesses changed after implementation started, reproduce the failure on the approved baseline before updating RED.

For an existing-test correction, keep the exact path's test_corrections record with plan, requirement, conflict, and source proof. The saved correction JSON also includes path, candidate, planSha256, and termsSha256 for the candidate being reviewed. Review the requirement conflict before editing and attach the candidate-bound proof at Quality. Include active preexisting_tests overrides in the approved testPaths for durable verification. Final candidate checks apply test integrity rules to classified paths, including work edited through other tools. Project-local registration, trust, and tool coverage determine when the live hook runs.

If guardrail state is stale, preserve the prior task checkpoint, release it, and activate with the current approved receipt.

## Legacy evidence

Set legacy.red to proven, reconstructed, or missing. Link original RED evidence when proven. For legacy work with a known original commit, run capture with the scope input and the full original commit ID to rebuild the starting inventory from Git. Reconcile separate uncommitted starting work from preserved records. For a reconstruction, run the requirement test against that baseline where feasible, retain the original chronology, and give legacy.reconstruction the proof of the reconstructed run. Check whether the accepted Quality rules allow a gap disposition and include that allowance in the approved terms. When they allow it, record the human's explicit decision as legacy.disposition with decision `accept-gap`, by, reference, candidate, planSha256, and source. The proved decision JSON repeats those fields and includes termsSha256 for the approved terms. A changed plan or candidate needs a new decision. If the rules require original evidence and it is unavailable, route the legacy task to Roadmap Review or leave it open.
