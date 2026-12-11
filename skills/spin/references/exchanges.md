# Local exchanges

Use in the caller's selected workspace and preserve its authorization and stopping point. Schema-1 legacy exchanges remain compatible. Milestone exchanges use schema 2 on compatible legacy layout 3 or canonical layout 4; follow the typed section below. Use `node <spin>/scripts/exchange.mjs`; inspect the current record before preparing an update.

Apply [evidence roles](../../overdrive/references/evidence-roles.md). Current questions and incorporated answers can be citations/results for affected work; advisory or audit-only record gaps do not create holds.

For a Hamon-to-Overdrive handoff, carry the feature listing derived from the idea, requirements, and context alongside the exact accepted requirements binding and direction. Use the existing requirement and criterion IDs to connect the list to the frozen model; the list does not independently authorize new scope.

## Milestone requests and dispositions

For milestone delivery, `ask` accepts schema 2 with the same question, requirement links, direction and triage fields, replacing `affectedTasks` with `affectedWork:[{milestoneId,taskIds?}]`. Omit `taskIds` to scope all work in that milestone. A typed origin has `unitKind:'milestone'`, `milestoneId`, saved `stage`, and exact `checkpoint`, `plan`, `taskSet` proofs; an active child additionally binds `taskId`, `epoch`, `baseline`. The writer freezes mutable checkpoint context. Do not use a schema-1 task string to identify a milestone or child.

Responses/resolutions retain their existing schema 1. Changed intent needs accepted replacement requirements and exact adopting milestone roadmap/approved plan in the resolution evidence; a response alone does not clear a hold. The scoped state reader derives holds without globally blocking independent tasks. For cancellation, `dispose` uses schema 2 with `work:{milestoneId,taskId?}`, exact request/cancellation proofs, the actual named owner's decision reference/reason, requirements binding and evidence. Separate affected children retain independent dispositions.

[Milestone workflow and commands](../../overdrive/references/milestone-workflow.md) · [complete draft record examples](../../overdrive/examples/milestone-records.mjs)

The request/checkpoint fields in the remaining sections describe schema-1 legacy delivery. Use the typed scope above for milestone work.

## Request

Classify every new question with [open-decision triage](../../overdrive/references/open-decisions.md). Include `triage` and keep `blocking` consistent with its derived result. Preserve affected links for deferred questions without creating a Spin hold. A high/critical question blocks only when required now and no authorized alternative exists.

`ask INPUT.json` freezes schema 1 with: id, kind (`handoff`, `clarification`, or `feedback`), from/to (`hamon` and `overdrive`), owner, question, rationale, expectedResponse, requirements, requirementIds, criterionIds, directionIds, origin, affectedTasks, and blocking. requirements contains a revision proof and, for delivery or initial handoff, acceptance proof. A frozen unaccepted draft is valid for feedback. Use existing stable IDs and exact whole-file proofs; the latest-revision index is not authority.

origin records the task, saved stage, roadmap/workflow proofs, and candidate digest when relevant. Mutable source, workflow, and checkpoint context is captured into exact-byte immutable copies so later progress does not corrupt the exchange. Context snapshots describe the request; they do not grant permission to alter the source.

For a blocking delivery question, use the active task and bound requirement revision. Describe which action is blocked and retain the checkpoint stage. Write through the existing checkpoint writer using schema 4, its exact requirements binding, and every effective request proof in spinHolds. Use blocked for missing evidence and paused when a named human decision is outstanding, with the existing recovery fields. Informational feedback does not create a hold.

## Response

Load the destination skill and let it answer within its role. Do not ask the named human until that workflow has checked existing evidence. `respond ID INPUT.json` freezes schema 1 with id, request proof, previous response proof when one exists, disposition, answer, by, reference, evidence, and optional replacement requirements.

Disposition is existing-intent, technical-feedback, proposed-change, or unresolved. Existing intent cites the exact governing requirement proof. Proposed changes remain proposals until the named owner's acceptance exists. An unresolved reply leaves the question waiting. Return request and response IDs and evidence to the requester.

## Incorporation and recovery

`resolve ID INPUT.json` records schema 1 with request and terminal response proofs, outcome (incorporated, no-change, or cancelled), by, reference, reason, and evidence. A requester can record no-change when the accepted intent already governs its work. An unresolved answer cannot be incorporated.

For changed intent, first obtain accepted replacement requirements, the adopting accepted roadmap, and an approved replacement plan when delivery is already in Implementation or later. Bind them through the existing paused checkpoint procedure, preserving the stage. Include the exact roadmap acceptance and approved workflow proofs in incorporation evidence. Only then resolve the exchange and clear the corresponding checkpoint hold through the existing recovery procedure. Another open exchange remains blocking.

Cancellation requires the named exchange owner's recorded reference and reason. A cancelled blocking requirement question still needs a disposition for affected work or task closure; cancellation alone does not settle intent. To keep an affected task open, obtain the named owner's explicit disposition and run `dispose ID INPUT.json`. The schema-1 input contains task, exact request proof, cancellation proof, outcome `no-longer-blocking`, the task's current accepted requirements binding, by, reference, reason, and evidence. The helper verifies the task and owner before creating an immutable per-task disposition. Each cancelled question has independent disposition evidence that survives later checkpoints. Then use the ordinary owner-bound checkpoint recovery record to clear a paused checkpoint at its saved stage. Repeated identical requests/updates reuse their immutable records; conflicting retries and response forks fail. A confirmed dead writer PID can be recovered under a serialized takeover. A live or unidentifiable lock, or an interrupted takeover guard, must be inspected rather than overwritten.

## Inspection

`status` or `status ID` reads evidence without refresh or other writes. Open, waiting, responded, incorporated, and cancelled are distinct states. Report unavailable or stale evidence as unverified. Do not label a technical answer as requirement acceptance, roadmap acceptance, plan approval, or Quality. The approved requirement and delivery procedures still own those decisions.
