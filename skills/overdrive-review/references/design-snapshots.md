# Design snapshots

Prepare a scratch JSON with `title`, a `summary` that leads with the review decision and scope, and `sourceProof` from the [proof helper](../../overdrive/references/approval-evidence.md#roadmap-review-and-approve). Point the proof at the durable, revision-specific design source and preserve earlier sources. Set `roadmapArtifact` to the exact frozen governing roadmap. The recorder saves its digest and the Design tab shows its declared rules. Use `system` for the high-level map and include `frontend` and `backend` when their details help the review. Each has `nodes` and optional `edges` and `decisions`. Nodes have `id`, `name`, `summary`, and acceptance `checks`. Each edge supplies `from`, `to`, and `label` within its section. Open decisions have `question`, `owner`, and optional `rationale`.

- **Frontend** nodes add a `preview` with `message` and `action` for a screen state.
- **Backend** nodes add a plain-text `contract` field map for a service or API step.
- **System Design** nodes represent components such as clients, services, data stores, queues, and external systems. Use directed edges to label what crosses each boundary. Add a plain-text `details` field map for relevant facts such as `Boundary`, `Data ownership`, `Failure mode`, `Recovery`, and `Tradeoff`. Use acceptance checks for verifiable behavior and decisions for unresolved design choices.

Use **System Design** when a change spans system boundaries or changes data ownership, deployment topology, or reliability behavior. Add an optional plain-text `contract` field map to a `system.edges` entry to describe the data exchanged across that connection. Record the interface or protocol, payload or request and response, and relevant error, ordering, or retry behavior. For example, a queue edge can describe `Interface` as `export.requested.v1`, `Message` as `jobId: UUID, region: string`, and `Delivery` as `At least once. Deduplicate by jobId.`

- Save named paths in `system.flows`. Each item has a unique `name` and `steps` in execution order, for example `{"name":"Generate CSV","steps":["dashboard","api","queue","worker"]}`. Every consecutive pair must have a saved directed connection. If a pair has multiple connections, add a `via` array containing one exact connection label per transition.
- Save trace rows in top-level `traceability`. Each row includes `criterion` (exact task acceptance text), `node` (system node ID), `check` (one of that node's saved checks), and `qualityRule` (an applicable roadmap rule with named test targets). Use `testCases`, `testScenarios`, or both for stable planned IDs. The recorder verifies the roadmap and design references. Approve verifies the IDs against their matching `cases.ids` or `scenarios.ids` group under `quality.testTargets[qualityRule]` in the plan.
- Include `testSuites` to present the [planned suite design](../../overdrive-plan/references/test-design.md#design-the-repository-suites). Each suite has `id`, `name`, `layer`, `verifier`, optional shared `setup`, and at least one item in `scenarios` or `cases`. Each item has `id`, `name`, `action`, `expected`, and optional `setup`. A scenario can list related case IDs in `cases`. Reuse the plan's test IDs and list the happy path first. The inspector shows linked criteria and Quality rules when the revision's traceability uses the same IDs.
- Add a `types` list to a case or scenario to show badges for `unit`, `integration`, `regression`, or `e2e`. For example, `["integration", "regression"]` identifies an integration test that protects existing behavior. An explicit execution type takes precedence over the suite's layer. A test marked only `regression` also inherits the type from a recognized suite layer. The suite header shows the types used by its cases and scenarios.

From either connected component, expand **Connections → Data contract** in the inspector. **Design details** holds screens and service contracts. **Traceability** shows saved links and lists roadmap criteria without a link. **Test suite** shows counts, setup, verifiers, and the actions and expected results for each planned scenario and case. **Decisions** brings together open questions from the whole revision. **Flows** plays the saved paths with their connection labels. Revisions without named paths show component review order. **Compare → Evidence → Revision field changes** includes changes to supporting details, flows, traceability, and suites. Older revisions with screen or service evidence use those saved items as their map. Link a specific revision with `#design?revision=<encoded-evidence-path>` and append `&inspector=suites` to open the suite view. Existing links with `track=frontend` or `track=backend` open the matching details group when available.

```shell
node "<installed-overdrive>/scripts/design-evidence.mjs" record T1 D1 .hamon/scratch/design.json
node "<installed-overdrive>/scripts/workflow.mjs" proof .hamon/evidence/design-review/T1/D1.json
```

Present the Design revision and its exact SHA-256. After the review, prepare a JSON with that digest as `designSha256`, `outcome` set to `approved` or `changes-requested`, and the reviewer's `by` and decision `reference`. Save it with the recorder and link the frozen design and decision from the task record. The recorder enforces the reviewer declared for that task. **Gates** shows the recorded decision separately from its verification. **Approved** requires a verified source and the designated reviewer on the accepted governing roadmap. Advisory approvals show **Decision recorded**.

```shell
node "<installed-overdrive>/scripts/design-evidence.mjs" decide T1 D1 .hamon/scratch/design-decision.json
```

The recorder preserves each stored revision and decision. For `T1` and `D1`, the decision is stored at `.hamon/evidence/design-review/T1/decisions/D1.json`. Use a distinct revision for each changed design. Older hand-written snapshots remain visible as legacy evidence.

## Architecture decision records

For an evidence-backed choice ready for review, add `architectureDecisions` to the Design JSON. Keep open questions in the existing `decisions` lists. Link the governing roadmap task and include:

| Field | Content |
| --- | --- |
| `id`, `title`, `owner` | The stable decision ID, decision title, and responsible person or role. |
| `context`, `choice`, `rationale`, `tradeoff` | The requirement or constraint, selected option, reason, and accepted consequence. |
| `components`, `verification` | Affected `system.nodes` IDs and one or more `{node, check}` pairs using their exact saved checks. |
| `alternatives`, `revisit` | Optional viable alternatives as `{choice, reason}` entries and the condition that would make the team reconsider. |
| `supersedes` | Optional `{id, artifact: {path, sha256}}` naming a different decision in an earlier frozen Design revision. |

Open **Decisions** to see the records on the selected revision, or select an affected component to read its decision beside the map. A mapped Blueprint or candidate card shows the chosen constraint in **Architecture → Traceability** and links back to that component. **Compare → Evidence → Revision field changes** shows added, edited, and removed records and the exact earlier decision a replacement cites. Review derives the approval label from the verified Design or delivery Plan receipt for that artifact. Bind the exact artifact in Plan so a replacement changes the approved terms and goes through the existing Approve procedure. [Author a decision](../../overdrive-plan/references/recipes/architecture-decisions.md)
