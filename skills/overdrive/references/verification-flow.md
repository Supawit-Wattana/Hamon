# Verification results and workflow transitions

Use this reference when planning resumable or multi-stage behavior, interpreting a failed or incomplete check, or recovering delivery. Preserve the approved commitment while verifying what changes across a transition. Keep one governing plan per milestone; relevant transition scenarios belong to its existing verification scope.

Follow the [shared guardrails](../../spin/references/guardrails.md): scope each hold to its dependency, reuse existing authority for unchanged in-scope repairs, and report actual outcomes without converting audit failures into gates.

## Plan relevant transitions

Choose scenarios for transitions the change actually touches. Reuse existing coverage that proves the same behavior; an ordinary isolated change does not need a workflow-wide transition matrix or a complete SDLC cycle per child.

For each selected scenario, record the starting state and exact work identity, triggering action, observable expected state/result, approved terms that remain unchanged, and the affected/independent work. Link its case or scenario ID to the existing plan and verifier.

| When the change touches | Useful transition and invariant |
|---|---|
| Interruption or task refinement | Stop → split → resume. Outstanding obligations, checks and dependencies survive; replacement children are fresh. A completed sibling cannot silently discharge unfinished work. |
| Execution evidence | Restart → fresh baseline/epoch → RED → production edit → GREEN. Historical results remain readable; current edit authority belongs to the exact attempt. Final witnesses and approved expectations remain intact. |
| Decisions and operation recovery | Approve → reject → retry an earlier request. The later canonical decision still governs; an exact retry recovers its receipt without restoring stale authority or changing current ownership. |
| Local feedback and prerequisites | Pending handoff → actual failed feedback → corrective work → current checks → actual retest. Preserve the old handoff; failed testing cannot satisfy a dependent prerequisite. |
| Holds and dependencies | Apply → propagate → resolve a scoped hold. Affected work and dependents remain held until the relevant condition clears; independent work continues and unrelated holds remain intact. |

Use the fastest layer that proves the boundary. Add CLI, native-hook or UI coverage when it proves a distinct contract at that interface. A list of passing unit tests alone does not establish a cross-stage invariant. Follow [test design](../../overdrive-plan/references/test-design.md) for approved IDs, denominators and amendment rules.

## Classify the observed result

Use the actual command, collected test IDs, assertion or failure signal, candidate and environment. Classify before choosing a fix or assigning a hold; multiple classes may coexist in one run.

| Classification | Observation | Consequence and next action |
|---|---|---|
| Accepted behavior failure | An exercised assertion disagrees with the approved product behavior. | The required result remains failed. Diagnose and fix within approved scope, then verify the current candidate. Route uncertain or changed product intent to Hamon through Spin. |
| Workflow-control failure | A transition loses an obligation, accepts stale evidence, ignores a rejection, or applies a hold/ownership change at the wrong scope. | Hold the affected transition. Preserve state and evidence, reproduce the transition, and correct its owning engineering boundary within authorization. |
| Test-environment or observation failure | Setup/import fails, intended tests are not collected, a tool targets the wrong control, or candidate identity/execution is unreliable. | The intended product outcome is unobserved. Restore the approved environment or observation and rerun; this supplies neither functional GREEN nor valid assertion RED. |
| Audit-only failure | A generated review page, export, summary or recurrence record fails while the required canonical authority/results remain verified. | Report the warning and share the underlying sources/results directly. Continue eligible delivery. Report a requested audit operation's own failure truthfully. |

An expected assertion RED is a valid step in the approved TDD cycle, not an unexpected defect or a new recurrence episode. An approved negative test passes when its expected failure behavior is actually observed. A failed assertion in a mandatory final check remains a failure even when the same assertion previously supplied useful RED.

Before crediting a pass, verify that the intended tests actually executed for the exact candidate. Exit code zero alone is insufficient when collection was suppressed or required named results are absent. A source synchronization or mutation overlapping a run leaves its overall candidate-bound pass unverified; use an isolated stable candidate and rerun the affected verification. Keep observed failures and unavailable required results visible rather than guessing their causes.

Report optional skips as limitations. Failed, skipped or unobserved **required** IDs remain in the approved denominator. Historical passes, synthetic demo results and another task/attempt's results do not replace current required observations. Use [named result recording](../../overdrive-implement/references/test-results.md) and the existing verifier-specific result contracts; a human result is an actual citation, not a fabricated command exit code.

## Scope recovery to the dependency

State which success claim or next action is unavailable, the affected work, the required result or decision, and the next owner/action. Keep the saved stage while doing authorized in-scope recovery. Continue independent authorized work. A whole-delivery hold needs a demonstrated dependency across all remaining eligible work.

Overdrive owns technical diagnosis, approved test-environment restoration and in-scope correction. These do not require a new approval merely because a check failed. A change to approved scope, obligations, expected outcomes, mandatory coverage/denominator, verifier, constraint or endpoint follows the existing amendment route. Hamon owns product intent; Spin carries the question and incorporation; the named human retains their decision and manual-testing authority.

Missing or failed required results cannot be relabeled audit, assigned low priority, removed from the denominator, or bypassed through another candidate's pass. A failed viewer or missing recurrence acknowledgment cannot create a delivery prerequisite. See [evidence roles](evidence-roles.md), [decision triage](open-decisions.md) and [milestone recovery](milestone-workflow.md).

### Example: runner failure before Review

M1's required integration command exits on an import error before collecting its UTC cases. The generated viewer also fails, and independent M2 is ready. Report a test-environment failure and an audit warning separately. M1 cannot claim GREEN or enter its dependent Review boundary; M2 may continue. Restore the recorded environment and run the same approved verifier against a stable M1 candidate. Credit only its actual named results. No new plan approval is needed for that authorized restoration.

## Learn from recurrence

Use an existing finding/task record to retain the classification, trigger, observed versus expected result, exact candidate/run, affected action, next owner and evidence link. This is a reporting shape, not a new CLI schema or mandatory separate ledger.

Compare verified distinct episodes before calling an issue recurring. Repeating the same unresolved check, replaying its report, or observing expected RED does not create another occurrence. If the cause is uncertain, record a recurring symptom without asserting an unverified mechanism. Follow the [existing recurrence procedure](investigation.md#recurring-issues-and-rework).

For authorized prevention, retain the smallest meaningful regression that fails for the old defect and passes for the correction, including the transition when that caused the escape. Record the detection gap: missing scenario, invalid observation, stale binding, or another evidenced cause. Prevention outside the approved delivery enters normal grooming; recurrence history, alert acknowledgment and RCA presentation remain audit and do not add gates.
