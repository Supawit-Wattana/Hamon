# Candidate and Quality evidence

For new milestone delivery, use [milestone candidate checks and Quality](milestone-workflow.md#execute-tasks-through-the-plan). The task/workflow receipt schemas and Git candidate commands below preserve the legacy route; do not substitute them for a milestone’s retained local candidate and typed results.

Run the Node.js helper from the project or Git worktree root. Replace `<installed-overdrive>` with the absolute path of the package loaded by the active harness.

~~~shell
workflow="<installed-overdrive>/scripts/workflow.mjs"
~~~

## Candidate and Quality

Use `candidate` for the task-owned diff against the approved starting inventory. The manifest lists changed paths, status, mode, base, and digest. Git-normalized candidate digests match across worktree, index, and commit. Recheck after interruptions or fixes. Use the same workflow receipt for architecture and test evidence.

~~~shell
node "$workflow" candidate .hamon/evidence/workflow/T1.json > .hamon/scratch/T1-candidate.json
node "$workflow" quality .hamon/evidence/workflow/T1.json .hamon/evidence/workflow/T1-checks.json worktree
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

Record the current human decision in the [task checkpoint](checkpoint-evidence.md#task-checkpoints). A current `changes-requested` decision blocks Quality and handoff. If the approved terms specify `quality.decisionBy`, save approval from that reviewer for this exact candidate before proceeding.

### Named test evidence

For workflow schema 3 and later, declare each named Quality target on the frozen roadmap rule as `testTargets`, for example `{"cases": 8, "scenarios": "all"}`. An integer is the minimum pass count. `"all"` requires every planned ID in that group to pass.

- In the workflow receipt, bind the matching check in `quality.testTargets` to its approved `cases` or `scenarios` groups. Each group contains `ids` and `minimumPassed`. Save `testResults` in the checked result JSON with one `{id, outcome}` per approved ID and group. Use `passed`, `failed`, or `skipped`. A missing or repeated ID leaves the check open. An exit status of zero still requires the approved passing count.
- For production work, bind the baseline command and assertions in `quality.red` as `{command, assertions: {ID: {path, expected}}}`. Save the assertion's `assertionId` in the RED receipt. In its result JSON, record `failure: {kind: "assertion", id, path, expected, actual}` for that failure. Use JSON scalars for `expected` and `actual`. The named assertion must fail for the approved expectation and its path must be a test witness.

[Test design](../../overdrive-plan/references/test-design.md) · [Record named test results](../../overdrive-implement/references/test-results.md#record-named-test-results)

### Record candidate findings

Save a findings JSON for the reviewed candidate. Include `task`, `workflow`, `candidate`, `planSha256`, `termsSha256`, and a `findings` list. Each finding has a unique `id`, a boolean `blocking`, a `disposition` of `open`, `fixed`, `disproved`, or `deferred`, and a `reference` to the evidence or deferred roadmap item. An empty list records a review with no findings. Save its whole-file proof as `findings` in the task checkpoint. Keep open blockers on the list and carry their IDs into review of a changed candidate until there is evidence for a resolved disposition.

Quality rejects a stale or unresolved findings proof. Mark blocked work in the checkpoint and clear the blocker after resolution. Copy the final findings proof into the handoff receipt.

For a commit or hosted endpoint, run `pre-commit` immediately before committing. It checks the staged candidate against the verified worktree, detects out-of-scope or unadopted changes, and verifies required non-hosted evidence. With a required hosted check, it lists the hosted checks and defers any required final Quality decision until their results are available. Otherwise it verifies any required decision before the commit. Record the authorized candidate commit's full ID and run final Quality on that commit.

~~~shell
node "$workflow" pre-commit .hamon/evidence/workflow/T1.json .hamon/evidence/workflow/T1-checks.json
node "$workflow" quality .hamon/evidence/workflow/T1.json .hamon/evidence/workflow/T1-checks.json commit '<full-commit-id>'
~~~

The commit check covers one direct child of the approved base or the first root commit. For integrations with a different tree or history, verify the integration under the approved review procedure.
