# Local CSV milestone

Hamon records the feature “Export reports by UTC dates”, criteria that include both dates and preserve omitted-date behavior, the chosen stack, and a first local-only deployment direction. The owner accepts that exact requirements revision. Spin carries it to Overdrive.

The roadmap milestone is **M-LOCAL: A locally testable CSV export**. Its scope includes date filtering and local verification; remote hosting and a changed CSV schema remain excluded. Its success conditions and Quality targets refer to the accepted criteria. A later milestone may depend on this local handoff. M-LOCAL is a delivery outcome, not a node for every coding step.

The governing P1 plan freezes obligations for date boundaries and existing export compatibility, exact test targets/verifiers, path scope, Blueprint, starting inventory, prerequisites and local endpoint. Its task list might be:

| Child | Outcome | Depends on | Verification |
| --- | --- | --- | --- |
| T-BOUNDARIES | Include both UTC dates | — | Fresh failed boundary assertion, then passing tests |
| T-COMPATIBILITY | Preserve omitted-date exports | T-BOUNDARIES | Fresh failed approved assertion for changed behavior, or verified reuse when no production edit is needed |
| T-LOCAL-GUIDE | Document local export/testing steps | — | Required document review |

The owner approves P1 once. If T-BOUNDARIES is too large, the agent stops it and saves T-START and T-END as its replacement group, preserving its obligations/checks and T-COMPATIBILITY’s dependency on that group. This is a bounded task refinement, with no new approval. Each new TDD child starts its own epoch/baseline and obtains its own valid RED. T-LOCAL-GUIDE can continue while an independent date-boundary clarification is pending.

If the proposed split changes “include the end date” to “exclude the end date”, that changes intent. Spin returns the question to Hamon; accepted requirements and the affected roadmap/plan are amended before that work proceeds. An unchanged implementation defect instead receives an in-scope corrective task under the governing plan at its saved Review/Quality stage.

Completing the rows does not complete the milestone. Current required checks, candidate architecture review, findings, and any named Quality reviewer must verify the exact full candidate. The agent saves one retained local handoff with runnable steps. The report says **“Local candidate ready; user manual testing pending”** until actual user feedback is recorded.

A successor binds the exact handoff and adopted local inventory. Later overlapping edits do not erase the first handoff’s retained bytes; the successor’s own regression results must prove the preserved contract.

[Commands and record contracts](../references/milestone-workflow.md)
