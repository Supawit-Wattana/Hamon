# Shared specialist coordination

Use when the owner requests delegation or applicable instructions authorize it. Resolve the selected command's domain, writes and stopping point first. One coordinator may load Hamon, Overdrive and Spin locally; a skill switch does not spawn a worker. Use the fewest specialists that improve independence, useful parallelism or context management. Direct execution remains available.

Apply the [shared guardrails](guardrails.md#delegation) to every assignment and incorporation. Required hook coverage follows the project's explicit policy and must be verified in the actual editing worker; optional hook availability does not become a new assignment or delivery gate.

Hamon owns intended behavior and acceptance coordination. Overdrive owns engineering and test design. Spin owns assignment mechanics, cross-domain exchanges and harness adaptation. The coordinator retains canonical record updates, incorporation and required human decision transport. A worker result is a proposal or observation until verified through the owning domain writer.

## Prepare and dispatch

1. Inspect current instructions, workspace, requirement revision, governing milestone plan/task set, holds and candidate. For legacy work preserve its existing task/checkpoint contract. Research may use an exact unaccepted requirements revision and can precede Git initialization. Do not create a legacy checkpoint to represent a milestone.
2. Select a [specialist](specialists.md), its domain skills and any review lenses. Read the [onboarding mapping and live capabilities](harness-onboarding.md). A configured role is not a verified executor. For Pi identify the actual extension or CLI; for board dispatch resolve the actual assignee/executor. Reuse existing authorization. Model/configuration changes and cloud context retain their existing approval boundaries.
3. Prepare a self-contained assignment: outcome, exact input proofs, required instructions, permitted actions/paths, checks and stopping point. Production work names the active eligible milestone child and epoch. Verify required worker hook coverage before edits. Authors return proposed content for the coordinator to publish; Operations uses existing scoped Spin procedures.
4. Run the read-only helper from the selected worktree using the same installed sibling bundle:

```sh
node "<spin>/scripts/delegation.mjs" prepare .hamon/scratch/assignment-request.json
```

The response contains `assignment`, `adapter`, and the existing context-policy preview. Retain that response in assignment-specific scratch when writable, or keep it in memory for a read-only command. Built-in skills can be names such as `"overdrive-implement"`; their hashes resolve against this installation's sibling bundle. Additional required project instructions can use `{name,source:{path,sha256}}`. Give the worker the actual skill locations and require reading them, including needed references. Skill availability or a hash alone does not prove instructions were loaded or followed. Keep required skill/source proofs when retaining results.

5. Dispatch with the observed native tool/CLI and its actual schema. Pass only the prepared context authorized for that route. A local worker receives scoped paths and required instruction locations. The text-only cloud sender returns advisory findings; it cannot execute a verifier or edit files. Required skill instruction text must already appear in the reviewed assignment text or source excerpts; otherwise preflight rejects that assignment. The payload and policy preview bind its identity. Never append private paths or unreviewed skill text to its approved payload. Return for a fresh preview if the approved payload changes. See [context policy](../../overdrive/references/worker-context.md).
6. Independent read-only assignments can run in parallel against stable inputs. Keep one production writer per shared worktree; serialize shared candidate/evidence changes. Separate-worktree parallel implementation requires an explicit integration contract and is outside this initial workflow.

## Controlled execution

After read-only preparation, use [the execution contract](delegation-contracts.md) to retain the packet, reserve any shared writer, record dispatch intent and acknowledge the actual child before edits. Exact retries reconcile rather than launch again. Collect signed native capabilities through an explicitly registered collector; fixture data and configured mappings cannot qualify a native child. The immutable lifecycle remains authoritative after a coordinator crash or missing runtime projection.

## Assignment request

The helper produces assignment schema 2 with an instruction manifest. Managed native execution also selects `executor:{scope,worker,context,backend,version}` from the actual mapping/profile. Required built-in procedures cannot be replaced by a custom source note; add project instructions separately. The helper expects `id`, `domain` (`hamon`, `overdrive`, `spin`), `role`, `action` (`read`, `write`, `verify`), `assignment` (outcome), `stop`, nonempty `skills`, `paths` (production write scope only), `sources`, `maxInputBytes`, route and work identity. Reviewer `lenses` may select requirements, implementation, architecture, test, security and change. Requirements lens belongs to Hamon; engineering lenses belong to Overdrive. `author` covers the assigned author/planner domain; `operator` uses Spin for bounded operational inspections. Write assignments in this helper are active Overdrive implementation only; setup and canonical draft publication keep their existing owning procedures.

- Milestone: `work:{kind:'milestone',milestoneId:'M1',taskId:'T1',epoch:2}`, with `stage` matching current saved state. Child is optional for milestone-level review/planning.
- Requirements: `work:{kind:'requirements',revision:{path,sha256}}`, with stage `discover`, `specify`, `review` or `research`. The named revision remains the selected target, including an intentionally historical review; the coordinator cancels the assignment when changing that target.
- Legacy: retain `task:'LEGACY_ID'` and its saved `stage`. Never supply both `task` and `work`. Legacy candidate digests remain `legacyCandidate` metadata rather than local-candidate proofs; actual legacy candidate readiness still uses the existing legacy domain writer.

Use [the worked local request](../examples/delegation-request.json) as a shape example; substitute actual returned IDs, proofs, observed route and approved paths. Its fixture placeholders are not authority.

## Results and incorporation

Native completion ends that native run. Retain its signed result/termination evidence before assignment verification and canonical incorporation. Capture actual worker/executor identity and reported model when available. Results for new assignments use `schemaVersion:2` and the [role-specific payload](delegation-contracts.md#typed-results-and-canonical-incorporation), plus `assignmentId`, `assignmentSha256`, `workerId`, `outcome`, `summary`, proof-based `evidence`, and the exact local `candidate` when assigned. Outcomes are `completed`, `partial`, `failed`, `cancelled` and `superseded`. Never convert truncated/partial output into completion.

```sh
node "<spin>/scripts/delegation.mjs" verify .hamon/scratch/prepared.json .hamon/scratch/result.json
```

Pure packet verification checks required instruction versions, role payload, assignment identity, cancellation, current governing context, execution branch/base and candidate. It reports native execution as unverified; managed lifecycle verification additionally joins the signed current native run and actual canonical incorporation receipt. Candidate-assessing milestone reviewers/verifiers must name a full current candidate. Its scope, starting inventory and base must match the governing plan, so a narrow manifest cannot hide other changed files. For implementation it permits expected in-scope source changes while retaining the task's plan, baseline and epoch. Read-only results must still match their exact source and workflow context. `requires-domain-writer` means the coordinator may assess incorporation using the owning domain's existing checks; it never claims GREEN, acceptance, Quality or a transition. Partial/failed outcomes are historical only. Preserve required test results, findings, denominators and actual human decisions.

## Cancellation and recovery

Cancel or stop the native worker, retain its actual handle/result reference, and record coordinator cancellation:

```sh
node "<spin>/scripts/delegation.mjs" cancel .hamon/scratch/prepared.json .hamon/scratch/cancellation.json
```

The decision contains actual `by`, `reference` and `reason`. Cancellation validates the retained assignment identity and worktree even when its source instructions have changed. The immutable receipt and lifecycle cancellation are keyed to the full assignment digest under `.hamon/coordination/assignments/`; late completed results remain unusable even when read-only inputs did not change. This receipt records coordination state and does not stop a native process. Keep a write reservation until independently correlated terminal/drain evidence or supported fencing permits release; timeout or a worker message alone is insufficient. For an implementation reassignment, stop the active child and release its exact guardrail activation through the existing milestone procedure; new production work gets the applicable fresh epoch, baseline and RED. A cancellation receipt alone grants no edit authority. New assignment identities require new IDs.

After coordinator restart inspect existing records, runtime handles and receipts before dispatching. Reuse a worker only while its context and execution identity remain applicable. Do not blindly retry unknown writes or silently switch executor/provider. Classify failures and hold only dependent actions; continue independent authorized work. Audit summaries and generated Review pages remain nonblocking. Finish at the selected command boundary with outcome, evidence limitations and next owner/action.
