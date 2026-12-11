# Milestone delivery

Use this workflow for new accepted Hamon handoffs. Preserve the meaning of saved legacy task roadmaps and their command aliases. Inspect the explicit record kind before choosing a route; matching names do not transfer authority.

Apply the [shared guardrails](../../spin/references/guardrails.md). Reuse exact existing authorization, keep audit gaps nonblocking and preserve standing project policy. Native edit interception is an explicit project choice, separate from the plan, TDD and candidate checks below.

## Ownership and decomposition

Hamon supplies the feature listing from idea, requirements and context, accepted requirements, and direction including tech stack and deployment. Spin records the exchange and carries clarification and feedback. Overdrive owns the delivery roadmap, engineering plans and TDD execution.

Groom drafts a `schemaVersion:2, kind:'milestone-roadmap'` with `milestones`, without an execution `tasks` array. Grind refines delivery outcomes, scope, direction, success conditions, dependencies, owners and gates into milestones. A milestone may exceed 60 minutes. Its acceptance criteria and mandatory direction link to the exact accepted requirements. Paper-only refinement remains proposed until the exact delivery roadmap is accepted.

Plan decomposes **one milestone into its execution tasks** and freezes a `schemaVersion:1, kind:'milestone-plan'`. One selected approved plan governs that milestone. Each obligation freezes an outcome, requirement/criterion/direction links, path scope and required check IDs. Each child names its obligations, outcome, owner, paths, dependencies, check IDs, estimate of 1–60 active minutes, and verification mode (`tdd`, `reuse`, or `non-code`). Include the initial task set, starting local-candidate proof, test design and denominators, approved verifier commands/reviewers, assertion cases/expected values, required Design decision, prerequisites, local endpoint, and `adjustmentPolicy:'bounded-v1'` in the plan approval.

The first delivery is a runnable local worktree candidate for the user to test manually. Deployment direction can describe later needs, but the first plan cannot authorize remote delivery. Follow the requesting workspace's Git boundary.

## Refine work within an approved commitment

The agent may split remaining work, reorder independent children, add an in-scope corrective child, or classify verified existing work for reuse under the approved adjustment policy. Stop an active child before publishing a new task set. Preserve original definitions, all obligations, required checks, scope, prerequisite groups and immutable evidence; give the adjustment a concrete reason. A dependency on a replaced parent remains dependent on its necessary replacement leaves.

**A valid task refinement needs no new human plan approval.** It does not create a new full SDLC cycle for every child. If remaining work will exceed the 60 active minute bound, split it into bounded children before continuing. The helper enforces declared child estimates of 1–60 active minutes. Reassess remaining active work and split it when needed; recorded wall-clock elapsed time is audit context, since waiting for a human does not prove active effort and cannot create a timer-only workflow hold. Completed tasks stay historical; add corrective work instead of rewriting their definitions.

An expanded path scope, changed obligation/outcome, accepted intent, test denominator/expected result, required check, verifier, dependency contract, constraint or endpoint is an amendment. Send changed intent to Hamon through Spin; obtain accepted roadmap changes when needed, then approve the exact amended milestone plan. Preserve the saved Review/Quality stage during in-scope recovery. A later unapproved draft never displaces the governing plan.

## Execute tasks through the plan

1. Inspect the exact milestone, governing plan, task-set proof, eligible children, holds and next owner/action. Verify the selected worktree. When hooks are required, distinguish registration from actual-session loading/trust and observed enforcement before covered edits. Build a typed pre-edit Blueprint for the approved starting inventory before covered production edits.
2. Start one eligible child. Its retained baseline and unique execution epoch bind the attempt. Write new coverage in a new file or use a supported append preserving all original test bytes and mode. A rewrite, deletion or rename needs the existing approved-requirement correction route; record its assertion case and rationale before editing.
3. Write the test and run the approved command/selector. Save the actual assertion failure, approved case and expected value, differing actual value, witness path/hash, task/epoch, plan/task-set, baseline and current candidate in a `milestone-task-observation`.
4. Record RED through the helper before the corresponding production edit. Setup failures, another child's RED, an old epoch, weakened witnesses, or a changed verifier cannot authorize edits. Each attempt has one immutable RED: a second RED cannot replace it, and all witnessed paths and modes remain fixed through GREEN and finish, including newly created or correction-authorized files. To change a witness, stop and restart with a fresh attempt. Keep test and production patches separate. Run the actual required checks and save GREEN/results for the exact candidate. Reuse/non-code tasks require actual verification and cannot authorize production changes.
5. Finish the child only after its required current results verify. Continue eligible independent children. An unresolved required critical/high question holds affected children and their dependents; medium/low and audit-only gaps do not hold delivery.
6. Once the tasks are verified, gather current milestone-level test/check results and the candidate Architecture/Infrastructure review as applicable. Implementation exit verifies these before Review. Resolve candidate findings, run final Quality, and obtain the named human Quality decision when required. A completed task count is insufficient. Every changed final test, including a newly added file, must be accounted for by verified task work or the applicable authorized correction. Unowned post-completion additions cannot enter Review.
7. Save one milestone local handoff with retained candidate bytes, exact plan/task set, check results, findings, decisions, lineage and manual-test instructions. **Local human testing remains pending until an actual cited human result exists.** Do not invent feedback, mark pending testing passed, or repeat the whole candidate/Quality/handoff cycle per child.

Stopped/superseded attempts remain addressable. A restarted child gets a fresh epoch and baseline; replay its approved failing assertion before new production changes. Releasing/re-activating the guardrail is explicit when its child identity changes. Inspect unverified or ambiguous state before resuming; do not infer current work from a matching title.

Plan and verify [relevant transitions and failure recovery](verification-flow.md) within the milestone's existing plan: interruption/refinement, rejection/retry, scoped holds, and actual local feedback when touched. Classify failed or incomplete checks before choosing recovery. Preserve the saved stage and approved terms for in-scope fixes; continue independent eligible work.

## Local candidates and prerequisites

`local-candidate.mjs` retains exact file bytes, modes, deletions and original inventory under `.hamon/evidence/milestone-candidates/` and `milestone-blobs/`. Capture through the shared API; keep `.git`, the evidence store and escaping symlinks out of scope. No commit is required to retain a local result.

A successor plan names the exact required handoff proofs and captures the adopted starting inventory. When dependency state extends beyond editable scope, plan publication adds a retained `adoptionInventory` proof for the union, without expanding edit permissions. Handoffs retain an `adoptedCandidate` covering that state. Frozen verifier authority, expected assertions, metric and coverage contracts remain preserved; a matching check ID alone is insufficient. Its checks must preserve the applicable upstream requirement contracts and regression targets. Historical handoffs verify their retained candidates, rather than today's downstream files. For A→B→C where C names A and B, C may adopt B for overlapping state only when B's verified ancestry names that exact A and B preserves A's contract. Divergent overlapping siblings need reconciliation in the approved plan. A newer title or revision is insufficient.

## Agent CLI

Use the existing `generate-id.mjs scoped PREFIX --key CREATION_KEY --used ID ...` helper for new milestone, plan, obligation and child IDs, with used IDs from that typed namespace. Keep the SHA-256 naming convention and preserve known IDs during amendments.

Run installed helpers from the selected project. Resolve sibling paths from the same bundle. The paths below abbreviate `<overdrive>/scripts/workflow.mjs` as `$workflow` and `<spin-review>/scripts/workspace-review.mjs` as `$review`.

```sh
node "$review" update roadmap STREAM ROUND ROADMAP.json
node "$workflow" roadmap-accept SNAPSHOT.html DECISION.json
node "$workflow" milestone artifact DESIGN_OR_ARCHITECTURE_OR_INFRASTRUCTURE.json
node "$workflow" milestone design-decision DESIGN_PATH DECISION.json
node "$review" update milestone-plan PLAN.json
node "$workflow" milestone plan-approve PLAN_PATH DECISION.json
node "$workflow" milestone inspect MID --compact
node "$workflow" milestone checkpoint MID CHECKPOINT.json
node "$workflow" milestone tasks MID ADJUSTMENT.json
node "$workflow" milestone task-start MID TASK INPUT.json
node "$workflow" milestone activate MID
node "$workflow" milestone red MID TASK INPUT.json
node "$workflow" milestone green MID TASK INPUT.json
node "$workflow" milestone task-finish MID TASK INPUT.json
node "$workflow" milestone release MID RELEASE.json
node "$workflow" milestone task-stop MID TASK INPUT.json
node "$workflow" milestone implementation-exit MID INPUT.json
node "$workflow" milestone quality MID INPUT.json
node "$workflow" milestone quality-decision MID INPUT.json
node "$workflow" milestone handoff MID INPUT.json
node "$workflow" milestone feedback MID INPUT.json
node "$review" refresh
node "$review" serve
```

CAS record mutations (`plan-approve`, tasks, task lifecycle, checkpoint, candidate/Quality/handoff) carry `expected` (current checkpoint SHA-256, or null before first approval) and a stable filename-safe `requestId`. Retry the **same full input and request ID** after a lost response; conflicting reuse or stale new requests fail. Artifact capture and Design decisions use immutable proof publication; activate takes the explicit MID and returns an `activation` whole-file proof. Release takes MID and `RELEASE.json` containing that exact `activation` proof. Both share the worktree ownership lock; a delayed release cannot remove a later child/epoch. Retrying release after it already succeeded is harmless when no activation exists. Task-set adjustment additionally supplies `taskSet`; its `previous` proof identifies the exact old set. RED/GREEN inputs supply `observation:{path,sha256}`. Starting a production task supplies a typed `blueprint` proof; optional `testCorrections` maps test paths to `{caseId,reason}`. Plan approval supplies actual `by`, `reference`, exact `planSha256` and `termsSha256`. Quality decisions supply the exact candidate proof, actual named `by`, `reference`, and `outcome:'approved'|'changes-requested'`.

Milestone-level checks use `kind:'milestone-checks'`, exact `milestoneId`, `plan`, `taskSet`, `candidate` proofs and a `checks` array. Each entry records its approved `id`, verifier, actual `outcome`, `result`, `reference`, command exit code or reviewer/job result, named `testResults` and metric when required. Findings similarly use `kind:'milestone-findings'` with the same context and `findings` list. These required action results gate their dependent actions; a failed generated review/export is an audit warning.

The central UI reads these same records. Roadmap shows milestones and links to the exact governing plan; a milestone without one shows Plan needed or its exact draft. A milestone Plan defaults to Tasks and retains Document, Contents, Source, Compare, history and Evidence. Text/list views have no map controls. Overview shows milestone and active child; traceability follows child→obligation→plan→milestone→accepted requirements. Human decisions use exact proofs and original-request recovery. Offline exports remain read-only.

## Compatibility and explicit adoption

New workspaces use `.hamon/` layout 4. Compatible legacy-only `.overdrive/` layout-3 milestone writes and layout-2 task writes remain supported until explicit Spin migration. Migration preserves saved authority and immutable evidence through path aliases; it does not adopt tasks into milestones or grant new approval. Older bundles must not write layout 4.

Keep `workflow.mjs checkpoint LEGACY_ID` and the saved legacy task route available until adoption. A legacy task named `M1` and milestone named `M1` are different units; a child is `{milestoneId,taskId}`. Use `workflow.mjs milestone inspect MID` for the new route. No automatic reinterpretation or consolidation occurs.

For one unfinished legacy task, first release its active guardrail and resolve or explicitly carry its holds. Obtain the actual owner's approval of the new accepted milestone and plan, then run `workflow.mjs milestone adopt-legacy LEGACY_ID INPUT.json` with `milestoneId`, `expectedLegacy`, `expectedMilestone`, `by`, `reference`, `requestId`. One legacy task may transfer to one milestone. Original bytes remain intact; verified adoption redirects legacy resume and disables independent live legacy execution. Several legacy tasks cannot silently consolidate into one milestone.

## Author exact records

Use the [complete draft record builders](../examples/milestone-records.mjs) with real accepted requirement/roadmap proofs and actual verifier/case IDs. They supply plan, Blueprint, observation and task-set shapes without creating human authority. Save drafts through the canonical writers above; never substitute illustrative hashes or expected outcomes for actual results.

Capture a starting inventory using `captureLocalCandidate(root,{scope})` from [local-candidate.mjs](../scripts/local-candidate.mjs). Later observations call `captureLocalCandidate(root,{scope,inventory:verifyLocalCandidate(root,plan.inventory).manifest.inventory})` so their deltas share the original approved inventory. Read and validate retained proofs with `verifyLocalCandidate(root,proof)`. Invoke these installed ESM APIs through a short workspace authoring script, keeping its draft/output under the selected scratch directory. The APIs perform snapshot capture, not tests or approvals.

[Spin exchange schema](../../spin/references/exchanges.md) · [workspace version checks](../../spin-workspace-setup/SKILL.md#check-the-workspace-version) · [migration](../../spin-migrate/SKILL.md) · [worked local CSV flow](../examples/milestone-csv.md)

## Record local feedback and Design decisions

After a pending handoff, use `milestone feedback MID INPUT.json` with current `expected`, stable `requestId`, exact `handoff` proof and `localTesting` proof. A human result has `schemaVersion:1`, `kind:'milestone-local-test'`, `milestoneId`, exact `plan` and `candidate` proofs, `outcome:'passed'|'failed'`, actual `by`, `reference`, `result`, and optional exact local `endpoint`. The named tester is the plan endpoint’s `testBy` or its approving owner. Record only actual user feedback; the writer retains its bytes and revalidates historical outcomes. Passing feedback completes the milestone. Failure retains the prior handoff and returns to Review for new in-scope corrective work, current checks and a fresh pending local handoff. Failed testing cannot satisfy a new dependent milestone; after failure the hold remains until actual passing feedback. Changed commitments still require amendment.

Design decisions form an immutable ordered chain for the exact artifact. `design-decision` takes `expected` as the current Design decision SHA-256 (null for the first), `requestId`, `designSha256`, actual named `by`, `reference`, and `outcome`. A later canonical rejection holds live delivery even if the plan cites an earlier approval; old evidence stays readable. Retry the original request without changing its payload. Current-source and snapshot views report the selected plan’s blocked state rather than selecting a different draft.

Verifier result fields follow their authority: a command has its exact command and exit code 0; a named human reviewer has the actual reviewer and citation with no fictitious command/exit code; a hosted job has its exact job, HTTPS run citation and tested candidate. Trusted worktree path policy must agree with the plan’s disjoint test/production/non-code classification. Neither reclassification nor reuse can hide production edits made before valid RED.

Before approval, checkpoint may retain an exact working milestone roadmap in Groom/Grind or an accepted roadmap at Plan needed. Its `governing` plan is absent and no execution task is eligible. Approval selects the exact plan before Implementation. Unqualified checkpoint/resume inspection recognizes the active or sole new milestone, keeps legacy ready queues separate, and reports mixed-unit ambiguity.
