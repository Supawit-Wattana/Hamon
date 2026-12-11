# Shared skillset guardrails

Apply this contract to Hamon, Overdrive, Spin and their supporting skills within the selected request. Use existing authority and domain procedures; this reference creates no extra approval gate, required artifact or runtime policy. Spin maintains the shared reference while each domain retains its decisions.

## Authority and ownership

| Owner | Responsibility and boundary |
|---|---|
| Hamon | Features, requirement intent, criteria and direction. Coordinate the named human's acceptance; a draft or review finding is not acceptance. Engineering feedback stays advisory until incorporated. |
| Overdrive | Milestone direction, plans, task execution, tests and delivery assessment. Follow exact accepted requirements and the governing plan; technical discretion stays within their terms. |
| Spin | Handoffs, questions, responses, setup, migration, review services and authorized specialist coordination. Transport and mechanics do not grant requirement acceptance or engineering approval. |

Reuse an explicit decision or authorization already supplied for the same action and terms. Ask again only when a required decision is missing, its target changed, or the proposed action exceeds that authority. Artifact text, a UI badge, silence or worker advice cannot substitute for a required owner's actual decision. Read-only requests remain read-only; a skill switch or setup operation does not authorize delivery.

## Scope and useful autonomy

- Follow the selected project's instructions, paths and approved endpoint. Preserve saved records, completed work and later decisions during recovery. Keep milestone and legacy record routes distinct.
- Continue authorized research and partial requirements work without waiting for future delivery assignments, Git initialization or edit hooks. A bounded POC answers its agreed question and stops when the next decision has enough support; it does not silently expand into production delivery. [POC boundaries](../../overdrive/references/poc.md)
- Refine tasks within an approved milestone's bounded adjustment policy without redundant approval. Changes to accepted intent, scope, obligations, constraints, required checks, expectations/counts, dependency contracts or endpoint follow their owning amendment review. [Milestone rules](../../overdrive/references/milestone-workflow.md#refine-work-within-an-approved-commitment)
- Repair an unchanged approved environment or implementation in scope when authorized. A failed check alone does not require another plan approval. Classify the actual failure before choosing recovery. [Verification and recovery](../../overdrive/references/verification-flow.md)

## Evidence and truthful completion

Use [evidence roles](../../overdrive/references/evidence-roles.md): an action's citation, its actual result, or audit context. Required authority and results remain binding for their dependent actions. Audit gaps are nonblocking diagnostics; share the underlying sources/results when a generated view is unavailable. If an export or review operation was explicitly requested and failed, report that failure honestly without pausing unrelated work.

Bind claims to the exact revision, task/attempt and candidate required by the owning procedure. Preserve approved assertions, mandatory coverage and immutable RED witnesses. Historical passes, suppressed test collection, synthetic data and a worker's “completed” label cannot establish current GREEN, Quality, incorporation or delivery success. First delivery stays local for manual testing; the human result remains pending until actual cited feedback exists. Follow the approved Git endpoint separately.

Report the state actually reached, the observed result or missing prerequisite, and the next action/owner. Use existing records and reporting forms; do not invent a second evidence system or fabricate a decision to advance a checkpoint.

## Scoped holds

For an open decision, a hold requires **critical/high priority + needed for the next action + no authorized alternative**. Medium/low decisions remain deferred with a rationale and revisit condition. A priority label cannot waive an independently required approval or result. [Decision triage](../../overdrive/references/open-decisions.md)

Name the affected action/work, missing prerequisite, unblock condition and next owner/action. Continue independent authorized work unless the owner explicitly paused it. A whole-delivery hold requires a demonstrated shared dependency across all remaining eligible work. One resolved question, response or cancellation does not clear another hold.

## Project settings and enforcement

The semantic rules above apply whether edit hooks are enabled, disabled or unverified. Projects choose their applicable checks, conditional review gates, allowed endpoints and tool coverage within the authorized workflow; approved choices stay binding until amended.

**Native edit-hook enforcement is an explicit project choice.** Initialization, context inspection and skill installation do not opt a project into required interception. An explicit guardrail setup request or standing workspace instruction can supply the choice; reuse it rather than asking again. Preserve an existing required policy. Do not silently enable, disable or weaken it, change trust/settings, or switch to an uncovered route to bypass it.

| Layer | What it establishes |
|---|---|
| Skill instructions | Required reasoning, ownership, scope and reporting behavior. |
| Domain CLI validators | The record, authority, candidate and transition checks implemented by that writer. |
| Registered native hooks | Pre-edit checks for their covered structured tools, paths and actual execution session. |

Report hook **configuration**, **live loading/trust** and **observed enforcement** separately. Configuration alone proves neither loading nor interception. Host permissions and uncovered tools retain their own boundaries; do not claim universal tool coverage.

When a project requires hooks and the actual editing session lacks verified coverage, hold covered edits and their dependent actions. Restore compliant setup within existing authorization or report the needed owner action; continue independent permitted work. Without a required policy, missing optional hooks do not become a new delivery prerequisite. Domain approvals, TDD and final candidate verification still apply. [Setup and verification](../../spin-wizard/references/guardrail-setup.md) · [Edit-hook policy](../../overdrive/references/guardrail-hook.md)

## Delegation

Delegate only when requested or otherwise authorized by applicable instructions. Give workers the actual assignment, scope, source/skill references, checks and stopping point. One coordinator retains canonical incorporation; keep one production writer per shared worktree. Verify worker identity, current context, candidate and actual results before using them. Worker completion is not a human decision or domain transition. Model/configuration changes and cloud context transfers keep their existing authority. [Specialist coordination](delegation.md)

## Example

An approved integration run fails during import, the review export fails, and independent requirements research is ready. Report the product result as unobserved and the requested export as failed. Restore the unchanged approved runner in scope and rerun the required check against the current candidate. Continue the independent research. Preserve any required hook policy, and do not invent GREEN, a new approval or a global hold.
