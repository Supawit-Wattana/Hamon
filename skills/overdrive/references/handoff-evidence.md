# Handoff evidence

For new milestone delivery, retain the local candidate, exact plan/task set, results, lineage and manual-test instructions through [milestone handoff and feedback](milestone-workflow.md#agent-cli). Actual human testing remains pending until cited feedback. The task/Git receipt contracts below retain their legacy meaning.

Run the Node.js helper from the project or Git worktree root. Replace `<installed-overdrive>` with the absolute path of the package loaded by the active harness.

~~~shell
workflow="<installed-overdrive>/scripts/workflow.mjs"
~~~

## Verify a recorded handoff

Save a JSON handoff receipt after checking the endpoint. Include `workflow` and `checks` paths, the `candidate` digest, and the full `commit` if the endpoint requires one. Copy the candidate checkpoint's whole-file `findings` proof for schema 4 and later, and its `qualityDecision` proof when recorded. The human decision is required when the terms specify `decisionBy`. Verify the receipt before saving `done/done` with its path in `handoff`.

For a hosted endpoint, add endpoint as a proof of a saved JSON observation from the hosting service. Include kind, target, commit, candidate, reference, and state. Match target to the approved endpoint and reference to an HTTPS result in that repository. Record `published` for a push, `open` or `merged` for a pull request, or `merged` with a full mergeCommit ID for a merge. Capture the status from the authorized hosting interface. The helper validates the saved observation against the approved target and candidate.

For a merge, make the integration commit available in the local Git object database. When its tree matches the reviewed commit, the handoff reuses the candidate's checks. For a changed tree, `node "$workflow" merge-candidate <workflow> <reviewed-commit> <merge-commit>` reports the exact integration digest and base. When the approved task paths match, rerun the approved Quality checks on that merge revision. Record their results against the integration digest and add `integration.checks` as the whole-file proof of the check receipts. Add `integration.qualityDecision` for the integration digest when the approved plan requires that decision. Changes to approved task paths require an amendment and a newly reviewed candidate with the delivered tree. Keep the task at handoff and report any missing merge object or verification evidence.

~~~shell
node "$workflow" handoff .hamon/evidence/workflow/T1-handoff.json
node "$workflow" proof .hamon/evidence/workflow/T1-handoff.json
~~~

Use the full commit ID from the saved candidate in the handoff receipt. `handoff` can inspect history after a newer plan becomes current. Live completion and current prerequisites check the saved roadmap, plan, candidate, and hold. A prior-roadmap handoff needs the approved carry-forward route. An uncommitted handoff can be checked only while the original candidate is available in its worktree. For dependencies across worktrees, share the durable receipt and its evidence and use the recorded commit where the agreed endpoint permits it.
