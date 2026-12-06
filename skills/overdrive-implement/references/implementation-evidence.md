# Implementation evidence

Run the Node.js helper from the project or Git worktree root. Replace `<installed-overdrive>` with the absolute path of the package loaded by the active harness.

~~~shell
workflow="<installed-overdrive>/scripts/workflow.mjs"
~~~

## Save architecture evidence

After verifying the [pre-edit map](../../overdrive-review/references/architecture.md#build-the-implementation-map), run `proof` on its frozen HTML and save it as `architecture.implementation` in the workflow receipt. For schema 3 and later, `approval` reports `implementationMap: true` when it matches the approved starting inventory. Required hooks check this before covered edits. Keep the map for the life of the approved plan.

After implementation exit, build and verify the [candidate review](../../overdrive-review/references/architecture.md#prepare-the-architecture-review). Save the whole-file proof as `architecture.candidate` and refresh the shared page before advancing to Review. Update both if the candidate changes.

When the plan binds Design evidence, architecture cards can reference the saved System Design node IDs. The map builder checks those IDs against the bound Design and records its artifact proof with the Blueprint or candidate. The viewer uses that proof to [trace code to requirements](../../overdrive-review/references/workspace-review.md#trace-code-to-requirements).

## Verify implementation exit

After GREEN, capture the current [candidate](../../overdrive/references/quality-evidence.md#candidate-and-quality). Use the `implementationChecks` returned from `approval` to find the local verifiers required for this task. Run those approved commands and save their observations in the standard checks file. Then verify the worktree before candidate review.

For test-count targets, save [named outcomes](test-results.md#record-named-test-results) and report the observed numerator and approved denominator.

~~~shell
node "$workflow" implementation-exit .overdrive/evidence/workflow/T1.json .overdrive/evidence/workflow/T1-checks.json
~~~

The helper verifies approval, the required Blueprint, test integrity, and scheduled receipts against the worktree candidate. Omit the checks path when no local checks are scheduled. Keep failures in implementation. Reuse current local receipts at final Quality.

## Required guardrail mode

When the project has chosen mandatory hook enforcement, save its standing path policy in .overdrive/guardrail-policy.json. It contains required set to true, plus nonempty test_patterns and production_patterns arrays. Configure and trust the correct harness adapter. Run activate after plan approval and before test edits. Run release when switching or handing off a task. A worktree in required mode blocks covered edits while idle and supports one active task at a time.

~~~shell
node "$workflow" activate .overdrive/evidence/workflow/T1.json
node "$workflow" release .overdrive/evidence/workflow/T1.json
~~~

On a covered edit, the hook verifies approved revisions and scope. With schema 3 and later, save the [Blueprint proof](#save-architecture-evidence) before editing tests or production files. For RED, save an observation JSON with `command`, `base`, `outcome: "failed"`, the nonzero `exitCode`, and `result` describing the observed assertion failure. Record `plan`, `planSha256`, `termsSha256`, `command`, `evidence`, and the observation's `source` proof in `red`. Put the current `red` record in both the durable workflow receipt and the active `guardrail.json` before a covered production edit. On reactivation, the helper restores recorded RED bound to the same approval and the hook rechecks it and its witnesses on covered edits.

Run `capture` on the witness paths. Copy each file’s `sha256` into `test_sha256` and `blob` into `test_blobs` in both RED files. Worktree and index checks verify local bytes. Commit checks use the Git blob. Under schema 3 and later, add the [approved assertion and observed failure](test-results.md#record-named-test-results). If the witnesses changed after implementation started, reproduce the failure on the approved baseline before updating RED.

For an existing-test correction, keep the exact path's test_corrections record with plan, requirement, conflict, and source proof. The saved correction JSON also includes path, candidate, planSha256, and termsSha256 for the candidate being reviewed. Review the requirement conflict before editing and attach the candidate-bound proof at Quality. Include active preexisting_tests overrides in the approved testPaths for durable verification. Final candidate checks apply test integrity rules to classified paths, including work edited through other tools. Project-local registration, trust, and tool coverage determine when the live hook runs.

If guardrail state is stale, preserve the prior task checkpoint, release it, and activate with the current approved receipt.
