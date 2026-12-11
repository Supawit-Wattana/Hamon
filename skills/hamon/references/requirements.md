# Requirements and direction

Use for Hamon develop, requirement review, amendment, handoff, or an Overdrive clarification. Operate in one selected workspace. Before new feature writes, use the shared [workspace version check](../../spin-workspace-setup/SKILL.md#check-the-workspace-version) and initialize or explicitly migrate when needed. That service owns supported layout versions and compatibility; preserve existing authority and evidence.

Apply the [shared guardrails](../../spin/references/guardrails.md) during discovery, authoring, acceptance and handoff. Use [evidence roles](../../overdrive/references/evidence-roles.md) to cite intent and research, record observed outcomes, and keep audit history nonblocking. Storage readiness applies to structured writes; it is not a prerequisite for useful read-only discovery or partial working notes.

## Author and freeze

Read the project and saved requirements first. Separate requirements (observable behavior and criteria) from direction (mandatory constraints and preferences with rationale and priority). Preserve the owner’s language where it controls intended behavior. Ask focused questions only when evidence does not settle an owner decision. Retain unresolved decisions with affected requirements and apply [open-decision triage](../../overdrive/references/open-decisions.md). Each new decision carries `triage`; its existing `blocking` flag must match the priority/required-now/authorized-alternative rule. Medium/low decisions stay visible and nonblocking; independent eligible work continues.

Write a requirements JSON object. The [requirements validator](../../overdrive/scripts/requirements-evidence.mjs) enforces the field contract: schemaVersion, stream, revision, title, owner, problem, users, outcome, successMeasures, scope, requirements, direction, assumptions, decisions, and contextSources. Each requirement has id, behavior, and acceptance entries with id and text. Direction entries have id, kind (`constraint` or `preference`), text, rationale, and nonnegative integer priority. If no additional direction applies, record the owner's explicit statement in directionDisposition. Generate stable IDs with the installed Overdrive ID helper. Do not invent missing human decisions.

```sh
node <hamon>/scripts/requirements.mjs snapshot .hamon/scratch/requirements.json
```

This freezes an unaccepted revision under `.hamon/requirements/<stream>/<revision>/`. Identical retries reuse it; changed content needs a new revision. Inspect without writing. A revision path also verifies its sibling acceptance receipt when present; an invalid receipt is reported as an error:

```sh
node <hamon>/scripts/requirements.mjs inspect <requirements-path>
```

### Feature listing from idea, requirements and context

Produce an explicit **Feature listing** in Hamon's discovery output, requirements review, and handoff. Derive it from the user's idea, existing or emerging requirements, and relevant workspace context: existing behavior, documents, prior decisions, and constraints. Refine the list as requirements and acceptance criteria become clearer. Distinguish requested features, existing behavior to preserve, and inferred proposals. Context informs the list; it does not automatically add delivery scope.

For each feature, show:

| Field | Capture |
|---|---|
| Feature | A concise name and intended user-visible behavior or outcome |
| Origin | The user's idea, requirement or criterion, relevant context source, or a clearly labeled inference |
| Scope | Proposed, included, deferred, excluded, or awaiting an owner decision, matching the current revision's actual state |
| Requirements and criteria | Links to the existing requirement and acceptance IDs that define included behavior; show unresolved links as open during discovery |

Start with proposed features during discovery and refine their requirements and criteria before presenting acceptance. Keep deferred or excluded features in the scope discussion, and give unresolved intent its existing owned decision. Avoid implementation tasks or speculative technical components in this list; Overdrive owns that breakdown.

The list is a readable view of the existing requirements model: commitments live in `requirements`, `scope`, `decisions`, and `direction`, with workspace sources in `contextSources`. Use existing requirement and criterion IDs as the traceability anchors. A separate feature schema, approval, or generated artifact is unnecessary. Review the list alongside the exact frozen revision; a summary cannot change its accepted scope.

Carry the feature listing with accepted requirements and direction through Spin. Overdrive uses it as intake to reconcile feature coverage and prepare its implementation roadmap, following the exact accepted requirements when a summary is stale.

### Tech stack and deployment

Include explicit **Tech stack** and **Deployment** sections in software requirements drafts:

| Section | Capture |
|---|---|
| Tech stack | Existing languages, runtimes, frameworks, storage, and integrations; required or preferred choices with their rationale |
| Deployment | Target hosting or runtime, environments, release constraints, and relevant operational needs |

Distinguish existing project facts, confirmed constraints, preferences, and open choices. Store agreed stack and deployment direction in the existing `direction` entries as constraints or preferences. Record unresolved choices in `decisions`, with their owner and affected requirement IDs; mark whether each blocks delivery. Record deliberate delegation of a choice to Overdrive as direction. Use Spin for Overdrive's technical assessment when needed.

Record the first delivery's Deployment direction as a constraint: the candidate runs on the user's local machine for local manual testing. Keep remote deployment as a later decision after the user's local feedback, and carry the constraint into the accepted handoff.

Carry both sections into the reviewed handoff. Overdrive develops the implementation and deployment plans under the agreed direction and authorized endpoint.

### POC intent and delegation

For a POC, settle the question, intended outcome, scope, success criteria, constraints, and local testing direction. Record permitted reversible technical exploration as direction and keep assumptions distinguishable from confirmed requirements. Use Spin to obtain Overdrive's technical assessment. The [POC delivery guide](../../overdrive/references/poc.md) defines the evidence package and decision authority: the user retains product decisions, while Overdrive may select or replace local approaches within the accepted direction and approved exploration terms.

## Acceptance

Present the feature listing with the exact snapshot, direction, scope, unresolved decisions, and proof. Only record the named owner's explicit acceptance. Put `by` and the actual decision reference in a local decision JSON and run:

```sh
node <hamon>/scripts/requirements.mjs accept <requirements-path> .hamon/scratch/decision.json
```

The returned revision and acceptance proofs are the delivery binding. A draft or a general instruction to continue is not a new requirement acceptance.

## Handoff and clarification

Verify the acceptance through `inspect <acceptance-path>`. Load [Spin](../../spin/SKILL.md), record a Hamon-to-Overdrive handoff carrying the feature listing, that binding, and direction, and let Overdrive investigate the workspace and prepare its implementation roadmap. A technical impact request before acceptance uses a feedback exchange with the exact unaccepted draft. Do not imply software editing is authorized.

For a question, inspect its exact revision and affected criteria. Existing intent can be cited without another approval. A changed or newly decided intent is a replacement revision with `supersedes` pointing to the prior proof, and requires the requirement owner's acceptance. Overdrive then controls roadmap and plan adoption. Keep drafts usable for technical feedback without describing them as accepted.
