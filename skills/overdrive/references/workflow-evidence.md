# Workflow evidence

Run the Node.js helper from the project or Git worktree root. Replace `<installed-overdrive>` with the absolute path of the package loaded by the active harness.

~~~shell
workflow="<installed-overdrive>/scripts/workflow.mjs"
~~~

Keep the roadmap, plan, decisions, and handoff in the existing task record. Keep one JSON receipt next to durable task evidence, for example .overdrive/evidence/workflow/T1.json. Use `schemaVersion: 2` when authoring a receipt or revising its approved terms. Previously approved unversioned receipts remain verifiable with their original inventory and digest. The human decision reference comes from the actual review conversation or approval record.

## Roadmap review and Approve

1. Run the following command for the exact versioned roadmap section. Use two unique markers around the approved content. Omit both markers to bind an immutable whole file. Keep approval and progress notes outside the hashed section.

   ~~~shell
   node "$workflow" proof .overdrive/tasks/T1.md '<!-- roadmap:R1:start -->' '<!-- roadmap:R1:end -->'
   ~~~

2. Supply that object as sourceProof in the Roadmap Review input. Supply both scope.in and scope.out as arrays of plain text. Build the shared review page, compare the selected roadmap revision with the source, and run proof on the whole frozen roadmap artifact under `.overdrive/evidence/roadmap-review/`. Present the source version and the shared page. Record the source and frozen artifact digests in the human's roadmap approval.
3. During planning, inspect the executing harness for a usable Floorplan skill and any required trusted hook. Run status with those observations. Use ready, missing, or unknown for Floorplan. Use trusted, untrusted, unavailable, or unknown for hook trust. The helper reports these observations, Git readiness, and the configured guardrail paths. It reads configuration and state. It does not execute Floorplan.

   ~~~shell
   node "$workflow" status ready trusted
   ~~~

4. Write the proposed scope as a JSON array of worktree-relative files or directories. Run capture before presenting the plan. Preserve its output as `inventory` in the receipt. Declare the test and production paths and the verifier for each required Quality check. Use empty lists for those categories when they are out of scope, and declare approved documentation or other non-code changes under `nonCodePaths`. Quality reports any changed path left unclassified. For each dependency in the accepted roadmap, attach a proof of its verified handoff to the plan. Git-visible tracked and untracked files are included in capture. An empty Git history yields a null base. Initialize Git before presenting a plan that requires Git handoff.

   ~~~shell
   node "$workflow" capture .overdrive/scratch/T1-scope.json
   node "$workflow" proof .overdrive/tasks/T1.md '<!-- plan:P1:start -->' '<!-- plan:P1:end -->'
   node "$workflow" terms .overdrive/evidence/workflow/T1.json
   ~~~

5. Include the plan digest and terms digest in the plan review. The terms bind the task ID, roadmap and plan IDs, approved paths, inventory, Git endpoint, Quality requirements, prerequisite handoff proofs, and any allowed legacy disposition. Record the explicit human decision, then run approval. Approval and activation require the exact task in the accepted roadmap and verified handoffs for its declared dependencies. Preserve earlier approved receipts when issuing a revised roadmap or plan.

   ~~~shell
   node "$workflow" approval .overdrive/evidence/workflow/T1.json
   ~~~

The receipt uses these fields. Each proof is the JSON object printed by proof. The reviewer and reference fields identify the decision owner and durable source of the explicit decision.

| Field | Content |
|---|---|
| schemaVersion | `2` for new or revised terms |
| task | Stable task ID |
| roadmap | id, source proof, artifact proof for the whole HTML, and approval with by, reference, sha256 for the source, and artifactSha256 |
| plan | id, source proof, scope array, endpoint, endpointKind, optional adoptPreexisting and carryForwardPrerequisites arrays, and approval with by, reference, sha256 for the plan, roadmapSha256, and termsSha256 |
| inventory | Unchanged output of capture for plan.scope |
| quality | `checks` array of required check IDs, `verifiers` mapping each ID to one `command`, `job`, or `reviewer`, required `testPaths` and `productionPaths`, optional `nonCodePaths`, optional `policy` proof, and optional `allowLegacyDisposition` boolean. Path lists contain approved worktree-relative files or directories. |
| prerequisites | Map from each required task ID to a whole-file proof of its handoff receipt |
| red, test_corrections | Saved test-first and correction evidence, as described below |
| legacy | Optional adoption status and disposition described below |

Use endpointKind `worktree` for an uncommitted handoff or `commit` for a local commit. For a hosted endpoint, choose `push`, `pull-request`, or `merge` and set endpoint to the repository's HTTPS URL followed by the agreed target ref, for example `https://github.com/example/project#refs/heads/main`. For an older hosted plan recorded as `commit`, review and approve the typed endpoint before relying on automated hosted completion checks.

If a task should absorb a user's earlier changes in an overlapping file, identify the changes in the plan and record its exact path in adoptPreexisting before approval. The candidate includes the adopted path's delta from the Git base. Without explicit adoption, the index and commit checks reject earlier changes even when the task changes the same path. Keep unrelated edits in their original worktree and isolate the approved work if needed.

When standing guardrail patterns apply, save a copy of the policy with the task evidence and put its whole-file proof in quality.policy. Current checks use the worktree's effective policy. Historical checks can use the approved snapshot even after that policy changes.

Verify dependencies from the same accepted roadmap revision. To reuse an earlier handoff after a roadmap revision, review that task's outcome and gate evidence against the revised requirements. If the human accepts reuse, include its exact handoff proof in prerequisites and list the task ID in plan.carryForwardPrerequisites for the new plan approval.

## Candidate and Quality

Use candidate for the task-owned diff relative to the approved starting inventory. The manifest includes paths, added/modified/deleted status, executable mode, relevant parent commit, and a digest. For version 2, the candidate digest uses Git blob IDs so standard line-ending and clean filters agree across the worktree, index, and commit. The manifest also includes the SHA-256 of the bytes read from each view. Compare the candidate again after interruptions and fixes. Use the same receipt as the workflow input to Architecture Review. Evidence checks refer to the candidate digest that was actually tested.

~~~shell
node "$workflow" candidate .overdrive/evidence/workflow/T1.json
node "$workflow" quality .overdrive/evidence/workflow/T1.json .overdrive/evidence/workflow/T1-checks.json worktree
~~~

The checks file contains entries with id, outcome, candidate, reference, and source. For each mandatory check, keep a proved JSON result that repeats those id, outcome, candidate, and reference values and records the actual observed result in result. Use outcome `passed` for a successful result. Also record the appropriate fields for its source.

| Result source | Additional fields in the proved JSON |
|---|---|
| Local command | command and exitCode equal to 0 |
| Hosted check | job with the approved job name, revision with the full tested commit ID, and an HTTPS check URL in reference |
| Human review | reviewer with the name of the person who reviewed the candidate |

Match the command, job, or reviewer in the result to the approved verifiers entry. If the result includes base, use the actual verified base. Take an older text log or chat reference through review before replacing it with structured evidence. Record real verifier results and human decisions. A digest validates the saved evidence against its recorded contents, while the reviewer or provider establishes the actual outcome.

For a commit or hosted endpoint, run quality with `index` immediately before committing the approved tree. The helper checks the staged candidate against the verified worktree and detects out-of-scope paths and earlier edits without explicit adoption. Run quality with `commit` and the full recorded candidate commit ID to check that exact commit. The commit check covers one direct child of the approved base or the first root commit. For integrations with a different tree or history, verify the integration under the approved review procedure.

## Verify a recorded handoff

Save a separate JSON handoff receipt after checking the agreed endpoint. Include workflow and checks as paths to the task's receipt and Quality evidence, candidate as the verified digest, and the full commit ID in commit for an endpoint that requires a commit. Keep these files under the task's durable evidence.

For a hosted endpoint, add endpoint as a proof of a saved JSON observation from the hosting service. Include kind, target, commit, candidate, reference, and state. Match target to the approved endpoint and reference to an HTTPS result in that repository. Record `published` for a push, `open` or `merged` for a pull request, or `merged` with a full mergeCommit ID for a merge. Capture the status from the authorized hosting interface. The helper validates the saved observation against the approved target and candidate.

~~~shell
node "$workflow" quality .overdrive/evidence/workflow/T1.json .overdrive/evidence/workflow/T1-checks.json commit "$handoff_commit"
node "$workflow" handoff .overdrive/evidence/workflow/T1-handoff.json
node "$workflow" proof .overdrive/evidence/workflow/T1-handoff.json
~~~

Use the full commit ID from the saved candidate as handoff_commit. Share the last command's proof as an approved prerequisite for dependent work. An uncommitted handoff can be checked only while the original candidate is available in its worktree. For dependencies across worktrees, share the durable receipt and its evidence and use the recorded commit where the agreed endpoint permits it.

## Required guardrail mode

When the project has chosen mandatory hook enforcement, save its standing path policy in .overdrive/guardrail-policy.json. It contains required set to true, plus nonempty test_patterns and production_patterns arrays. Configure and trust the correct harness adapter. Run activate after plan approval and before test edits. Run release when switching or handing off a task. A worktree in required mode blocks covered edits while idle and supports one active task at a time.

~~~shell
node "$workflow" activate .overdrive/evidence/workflow/T1.json
node "$workflow" release .overdrive/evidence/workflow/T1.json
~~~

On a tool-supported edit, the hook verifies the approved revisions and task scope. Record RED from the observed failing test. Save its JSON result with command, base, outcome `failed`, a nonzero exitCode, result describing the observed behavior failure, and the exact map of test_sha256 hashes. In red, keep the plan ID, planSha256, termsSha256, command, evidence reference, source proof of that JSON, and the same test_sha256 map. Preserve this record in the durable workflow receipt before handoff. Rerun RED when the witnesses or result change.

For version 2, run `capture` on a scratch JSON array containing the exact witness test paths. Use each returned file’s `sha256` in `test_sha256` and `blob` in `test_blobs`. Include both maps in the saved RED result and receipt. Worktree and index checks still verify the exact local witness bytes. The commit check verifies the recorded Git blob after normalization.

For an existing-test correction, keep the exact path's test_corrections record with plan, requirement, conflict, and source proof. The saved correction JSON also includes path, candidate, planSha256, and termsSha256 for the candidate being reviewed. Review the requirement conflict before editing and attach the candidate-bound proof at Quality. Include active preexisting_tests overrides in the approved testPaths for durable verification. Final candidate checks apply test integrity rules to classified paths, including work edited through other tools. Project-local registration, trust, and tool coverage determine when the live hook runs.

If guardrail state is stale, preserve the prior task checkpoint, release it, and activate with the current approved receipt.

## Legacy evidence

Set legacy.red to proven, reconstructed, or missing. Link original RED evidence when proven. For legacy work with a known original commit, run capture with the scope input and the full original commit ID to rebuild the starting inventory from Git. Reconcile separate uncommitted starting work from preserved records. For a reconstruction, run the requirement test against that baseline where feasible, retain the original chronology, and give legacy.reconstruction the proof of the reconstructed run. Check whether the accepted Quality rules allow a gap disposition and include that allowance in the approved terms. When they allow it, record the human's explicit decision as legacy.disposition with decision `accept-gap`, by, reference, candidate, planSha256, and source. The proved decision JSON repeats those fields and includes termsSha256 for the approved terms. A changed plan or candidate needs a new decision. If the rules require original evidence and it is unavailable, route the legacy task to Roadmap Review or leave it open.
