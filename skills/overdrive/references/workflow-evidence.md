# Workflow evidence

Run the Node.js helper from the project or Git worktree root. Its path below assumes the skill is installed as a project skill.

~~~shell
workflow=.agents/skills/overdrive/scripts/workflow.mjs
~~~

Keep the roadmap, plan, decisions, and handoff in the existing task record. Keep one JSON receipt next to durable task evidence, for example .overdrive/evidence/workflow/T1.json. The receipt binds decisions to their inputs. The human decision reference still comes from the actual review conversation or approval record.

## Roadmap review and Approve

1. Run the following command for the exact versioned roadmap section. Use two unique markers around the approved content. Omit both markers to bind an immutable whole file. Keep approval and progress notes outside the hashed section.

   ~~~shell
   node "$workflow" proof .overdrive/tasks/T1.md '<!-- roadmap:R1:start -->' '<!-- roadmap:R1:end -->'
   ~~~

2. Supply that object as sourceProof in the Roadmap Review input. Supply both scope.in and scope.out as arrays of plain text. Render the HTML, compare its content with the source, and run proof on the entire resulting HTML. Present the source version and viewer together. Record their digests in the human's roadmap approval.
3. During planning, inspect the executing harness for a usable Floorplan skill and any required trusted hook. Run status with those observations. Use ready, missing, or unknown for Floorplan. Use trusted, untrusted, unavailable, or unknown for hook trust. The helper reports these observations, Git readiness, and the configured guardrail paths. It reads configuration and state. It does not execute Floorplan.

   ~~~shell
   node "$workflow" status ready trusted
   ~~~

4. Write the proposed scope as a JSON array of worktree-relative files or directories. Run capture before presenting the plan. Preserve its output as inventory in the receipt. Use exact file paths or narrow directories so the inventory excludes unrelated work. Git-visible tracked and untracked files are included. An empty Git history yields a null base. Initialize Git if the directory has no worktree before presenting a plan that requires Git handoff.

   ~~~shell
   node "$workflow" capture .overdrive/scratch/T1-scope.json
   node "$workflow" proof .overdrive/tasks/T1.md '<!-- plan:P1:start -->' '<!-- plan:P1:end -->'
   node "$workflow" terms .overdrive/evidence/workflow/T1.json
   ~~~

5. Include the plan digest and terms digest in the plan review. The terms bind the task ID, roadmap and plan IDs, approved paths, inventory, Git endpoint, required Quality check IDs, and any allowed legacy disposition. Record the explicit human decision, then run approval. Recheck on resume and before editing. Preserve earlier approved receipts when issuing a revised roadmap or plan.

   ~~~shell
   node "$workflow" approval .overdrive/evidence/workflow/T1.json
   ~~~

The receipt uses these fields. Each proof is the JSON object printed by proof. The reviewer and reference fields identify the decision owner and durable source of the explicit decision.

| Field | Content |
|---|---|
| task | Stable task ID |
| roadmap | id, source proof, artifact proof for the whole HTML, and approval with by, reference, sha256 for the source, and artifactSha256 |
| plan | id, source proof, scope array, endpoint description, endpointKind, and approval with by, reference, sha256 for the plan, roadmapSha256, and termsSha256 |
| inventory | Unchanged output of capture for plan.scope |
| quality | checks array of required check IDs and optional allowLegacyDisposition boolean |
| legacy | Optional adoption status and disposition described below |

Use endpointKind worktree for an uncommitted handoff and commit for endpoints that involve committing. The Git endpoint still specifies the authorized target and external action, where applicable.

## Candidate and Quality

Use candidate for the task-owned diff relative to the approved starting inventory. The manifest includes paths, added/modified/deleted status, file content, executable mode, relevant parent commit, and a digest. Compare it again after interruptions and after fixes. Use the same receipt as the workflow input to Architecture Review. Evidence checks refer to the candidate digest that was actually tested.

~~~shell
node "$workflow" candidate .overdrive/evidence/workflow/T1.json
node "$workflow" quality .overdrive/evidence/workflow/T1.json .overdrive/evidence/workflow/T1-checks.json worktree
~~~

The checks file contains entries with id, outcome, candidate, reference, and an optional source proof for a local evidence artifact. Passing checks use outcome passed. Record test-first history, review findings, and human decisions in the existing task record. Include check IDs for every requirement in the accepted Quality rules and apply those rules when interpreting the results.

For a commit endpoint, run quality with index immediately before committing the approved tree. The helper checks the staged candidate against the verified worktree and detects staged paths outside scope or carried over from unrelated starting work. Keep overlapping prior edits out of the handoff unless the human included them in the approved task. Run it again with commit to verify the resulting local commit and return its Git reference before proceeding to the approved external endpoint. The commit check covers one direct child of the approved base or the first root commit. If a branch moved or integration produced a different tree, reconcile and verify it under the approved review procedure.

## Required guardrail mode

When the project has chosen mandatory hook enforcement, save its standing path policy in .overdrive/guardrail-policy.json. It contains required set to true, plus nonempty test_patterns and production_patterns arrays. Configure and trust the correct harness adapter. Run activate after plan approval and before test edits. Run release when switching or handing off a task. A worktree in required mode blocks covered edits while idle and supports one active task at a time.

~~~shell
node "$workflow" activate .overdrive/evidence/workflow/T1.json
node "$workflow" release .overdrive/evidence/workflow/T1.json
~~~

On a tool-supported edit, the hook verifies the approved revisions and task scope. Record RED from the observed failing test. In required mode add planSha256 and termsSha256 from approval and a source proof for the saved failing run to red, alongside the command, evidence reference, and test file hashes. Recheck after the proof tests or evidence change. If guardrail state is stale, preserve the prior task checkpoint, release it, and activate with the current approved receipt. Project-local hook registration, trust, and the executing harness's tool coverage determine when the hook runs.

## Legacy evidence

Set legacy.red to proven, reconstructed, or missing. Link original RED evidence when proven. For legacy work with a known original commit, run capture with the scope input and the full original commit ID to rebuild the starting inventory from Git. Reconcile any separate uncommitted starting work from preserved records. For a reconstruction, run the requirement test against that baseline where feasible, retain the original chronology, and give legacy.reconstruction the proof of the reconstructed run. Check whether the accepted Quality rules allow a gap disposition and include that allowance in the approved terms. When they allow it, record the human's explicit decision as legacy.disposition with decision accept-gap, by, reference, planSha256, candidate, and a source proof covering the decision and any agreed compensating checks. A changed plan or candidate needs a current disposition. If the rules require original evidence and it is unavailable, route the legacy task to Roadmap Review or leave it open.
