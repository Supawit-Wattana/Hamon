# Workflow evidence

Run the Node.js helper from the project or Git worktree root. Replace `<installed-overdrive>` with the absolute path of the package loaded by the active harness.

~~~shell
workflow="<installed-overdrive>/scripts/workflow.mjs"
~~~

Keep one workflow receipt per plan under `.overdrive/evidence/workflow/` and link it from the task. Use `schemaVersion: 3` for new and revised terms. Preserve earlier approved receipts with their original inventory and digests. Cite the actual human decision or approval record.

## Roadmap review and Approve

1. Run the following command for the exact versioned roadmap section. Use two unique markers around the approved content. Omit both markers to bind an immutable whole file. Keep approval and progress notes outside the hashed section.

   ~~~shell
   node "$workflow" proof .overdrive/tasks/T1.md '<!-- roadmap:R1:start -->' '<!-- roadmap:R1:end -->'
   ~~~

2. Supply that object as sourceProof in the Roadmap Review input. Supply both scope.in and scope.out as arrays of plain text. Build the shared review page, compare the selected roadmap revision with the source, and run proof on the whole frozen roadmap artifact under `.overdrive/evidence/roadmap-review/`. Present the source version and the shared page. Record the source and frozen artifact digests in the human's roadmap approval.
3. During planning, inspect any required hook in the executing harness. Run status with trusted, untrusted, unavailable, or unknown for hook trust. The read-only check reports that observation, Git readiness, availability of the bundled map builder, and configured guardrail paths. Build the map after Approve.

   ~~~shell
   node "$workflow" status trusted
   ~~~

4. Write the proposed scope as a JSON array of worktree-relative files or directories. Run capture before presenting the plan. Preserve its output as `inventory` in the receipt. Declare the test and production paths and the verifier for each required Quality check. Use empty lists for those categories when they are out of scope, and declare approved documentation or other non-code changes under `nonCodePaths`. Quality reports any changed path left unclassified. For each dependency in the accepted roadmap, attach a proof of its verified handoff to the plan. Git-visible tracked and untracked files are included in capture. An empty Git history yields a null base. Initialize Git before presenting a plan that requires Git handoff.

   ~~~shell
   node "$workflow" capture .overdrive/scratch/T1-scope.json > .overdrive/scratch/T1-inventory.json
   node "$workflow" proof .overdrive/tasks/T1.md '<!-- plan:P1:start -->' '<!-- plan:P1:end -->'
   node "$workflow" terms .overdrive/evidence/workflow/T1.json
   ~~~

   Insert the saved inventory into the receipt with a local script before running `terms`. If an applicable Approve rule declares `designApproval: true`, save the [Design artifact and approved decision](workspace-review.md#design-snapshots) as `plan.design.artifact` and `plan.design.decision` whole-file proofs. The Design must match this task and frozen roadmap and the decision must match that exact revision and the rule's `decider`. Inspect the relevant paths and use the receipt link for full file hashes.

5. Include the plan digest and terms digest in the plan review. The terms bind approved scope, inventory, Git endpoint, Quality requirements, prerequisite handoff proofs, and any allowed legacy disposition. A required Design approval binds both Design proofs and the frozen roadmap digest. [Scheduled Quality rules](grooming.md#quality-gate-metrics) also bind the frozen roadmap. Use the rule IDs for applicable `implementation-exit` and `quality-gate` checks. Implementation exit requires a `command` verifier. Test-first rules use RED and test-file protection evidence. Record the explicit human decision, update the task checkpoint's `workflow` to this receipt, then run approval. Live delivery and covered edits use that receipt when the checkpoint names one. The approved task must be ready or in progress, have acceptance criteria and verified prerequisite handoffs, and have no associated open roadmap decisions. Preserve earlier receipts for recorded handoffs.

   ~~~shell
   node "$workflow" approval .overdrive/evidence/workflow/T1.json > .overdrive/scratch/T1-approval.json
   ~~~

The receipt uses these fields. Each proof is the JSON object printed by proof. The reviewer and reference fields identify the decision owner and durable source of the explicit decision.

| Field | Content |
|---|---|
| schemaVersion | `3` for new or revised terms |
| task | Stable task ID |
| roadmap | id, source proof, artifact proof for the whole HTML, and approval with by, reference, sha256 for the source, and artifactSha256 |
| plan | id, source proof, scope array, endpoint, endpointKind, optional adoptPreexisting and carryForwardPrerequisites arrays, `design` proofs when required, and approval with by, reference, sha256 for the plan, roadmapSha256, and termsSha256 |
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

## Save architecture evidence

After verifying the [pre-edit map](../subskills/overdrive-review/references/architecture.md#build-the-implementation-map), run `proof` on its frozen HTML and save it as `architecture.implementation` in the workflow receipt. For schema 3, `approval` reports `implementationMap: true` when it matches the approved starting inventory. Required hooks check this before covered edits. Keep the map for the life of the approved plan.

After implementation exit, build and verify the [candidate review](../subskills/overdrive-review/references/architecture.md#prepare-the-architecture-review). Save the whole-file proof as `architecture.candidate` before final Quality. Update it if the candidate changes.

## Verify implementation exit

After GREEN, capture the current [candidate](#candidate-and-quality). Use the `implementationChecks` returned from `approval` to find the local verifiers required for this task. Run those approved commands and save their observations in the standard checks file. Then verify the worktree before candidate review.

For test-count targets, save [named outcomes](test-design.md#record-named-test-results) and report the observed numerator and approved denominator.

~~~shell
node "$workflow" implementation-exit .overdrive/evidence/workflow/T1.json .overdrive/evidence/workflow/T1-checks.json
~~~

The helper verifies approval, the schema 3 pre-edit map, test integrity, and scheduled receipts against the worktree candidate. Omit the checks path when no local checks are scheduled. Keep failures in implementation. Reuse current local receipts at final Quality.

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

Match the command, job, or reviewer in the result to the approved verifiers entry. If the result includes base, use the actual verified base. Take an older text log or chat reference through review before replacing it with structured evidence. Record real verifier results and human decisions. A digest validates the saved evidence against its recorded contents, while the reviewer or provider establishes the actual outcome.

Record the current human decision in the [task checkpoint](workspace-review.md#task-checkpoints). A current `changes-requested` decision blocks Quality and handoff. If the approved terms specify `quality.decisionBy`, save approval from that reviewer for this exact candidate before proceeding.

For a commit or hosted endpoint, run quality with `index` immediately before committing the approved tree. The helper checks the staged candidate against the verified worktree and detects out-of-scope paths and earlier edits without explicit adoption. Run quality with `commit` and the full recorded candidate commit ID to check that exact commit. The commit check covers one direct child of the approved base or the first root commit. For integrations with a different tree or history, verify the integration under the approved review procedure.

## Verify a recorded handoff

Save a JSON handoff receipt after checking the endpoint. Include `workflow` and `checks` paths, the `candidate` digest, and the full `commit` if the endpoint requires one. Copy the whole-file `qualityDecision` proof when there is a human decision. It is required when the terms specify `decisionBy`.

For a hosted endpoint, add endpoint as a proof of a saved JSON observation from the hosting service. Include kind, target, commit, candidate, reference, and state. Match target to the approved endpoint and reference to an HTTPS result in that repository. Record `published` for a push, `open` or `merged` for a pull request, or `merged` with a full mergeCommit ID for a merge. Capture the status from the authorized hosting interface. The helper validates the saved observation against the approved target and candidate.

~~~shell
node "$workflow" handoff .overdrive/evidence/workflow/T1-handoff.json
node "$workflow" proof .overdrive/evidence/workflow/T1-handoff.json
~~~

Use the full commit ID from the saved candidate in the handoff receipt. Handoff verification uses the recorded receipt even after a newer plan becomes current. Share the last command's proof as an approved prerequisite for dependent work. An uncommitted handoff can be checked only while the original candidate is available in its worktree. For dependencies across worktrees, share the durable receipt and its evidence and use the recorded commit where the agreed endpoint permits it.

## Required guardrail mode

When the project has chosen mandatory hook enforcement, save its standing path policy in .overdrive/guardrail-policy.json. It contains required set to true, plus nonempty test_patterns and production_patterns arrays. Configure and trust the correct harness adapter. Run activate after plan approval and before test edits. Run release when switching or handing off a task. A worktree in required mode blocks covered edits while idle and supports one active task at a time.

~~~shell
node "$workflow" activate .overdrive/evidence/workflow/T1.json
node "$workflow" release .overdrive/evidence/workflow/T1.json
~~~

On a covered edit, the hook verifies approved revisions and scope. With schema 3, save the [pre-edit map proof](#save-architecture-evidence) before editing tests or production files. For RED, save an observation JSON with `command`, `base`, `outcome: "failed"`, the nonzero `exitCode`, and `result` describing the observed assertion failure. Record `plan`, `planSha256`, `termsSha256`, `command`, `evidence`, and the observation's `source` proof in `red`. Put the current `red` record in both the durable workflow receipt and the active `guardrail.json` before a covered production edit. Rerun RED if witnesses or results change.

Run `capture` on the witness paths. Copy each file’s `sha256` into `test_sha256` and `blob` into `test_blobs` in both RED files. Worktree and index checks verify local bytes. Commit checks use the Git blob. Under schema 3, add the [approved assertion and observed failure](test-design.md#record-named-test-results).

For an existing-test correction, keep the exact path's test_corrections record with plan, requirement, conflict, and source proof. The saved correction JSON also includes path, candidate, planSha256, and termsSha256 for the candidate being reviewed. Review the requirement conflict before editing and attach the candidate-bound proof at Quality. Include active preexisting_tests overrides in the approved testPaths for durable verification. Final candidate checks apply test integrity rules to classified paths, including work edited through other tools. Project-local registration, trust, and tool coverage determine when the live hook runs.

If guardrail state is stale, preserve the prior task checkpoint, release it, and activate with the current approved receipt.

## Legacy evidence

Set legacy.red to proven, reconstructed, or missing. Link original RED evidence when proven. For legacy work with a known original commit, run capture with the scope input and the full original commit ID to rebuild the starting inventory from Git. Reconcile separate uncommitted starting work from preserved records. For a reconstruction, run the requirement test against that baseline where feasible, retain the original chronology, and give legacy.reconstruction the proof of the reconstructed run. Check whether the accepted Quality rules allow a gap disposition and include that allowance in the approved terms. When they allow it, record the human's explicit decision as legacy.disposition with decision `accept-gap`, by, reference, candidate, planSha256, and source. The proved decision JSON repeats those fields and includes termsSha256 for the approved terms. A changed plan or candidate needs a new decision. If the rules require original evidence and it is unavailable, route the legacy task to Roadmap Review or leave it open.
