---
name: overdrive-architecture-map
description: Use when Overdrive Architecture Review needs an interactive codebase map of an implementation candidate.
---

# Overdrive architecture map

Build a self-contained HTML map of the codebase around the reviewed task. The overview shows components. A component opens its files and neighboring relationships.

1. Reconcile the task record, approved plan, starting inventory, and current candidate. Identify the task-owned changes, including new untracked files and deletions. Follow the repository navigation rules. Read the relevant sources and record a reviewer-facing entry point, affected components, and directly relevant dependencies.
2. Project those facts into the input below in the worktree's .overdrive/scratch/. Confirm important calls, imports, or data flows in the source. Use unverified for a relationship that still needs proof. Document omitted boundaries or unresolved questions in coverage.
3. From the active Git worktree, run the bundled Node builder with the input JSON and output HTML paths. Save it below .overdrive/evidence/architecture-review/<task-id>/ using a separate candidate directory for each version. Verify the saved map with the same builder's --check mode. Link the HTML, Git base, and full candidate digest in the existing task record and review message.
4. Show which components and files to open first and which evidence to verify. Reconcile the saved map's changed paths against the task's starting inventory and current task-owned additions, modifications, and deletions. Run --check to verify the recorded paths. Rebuild during delivery when the change set or relevant context differs. For standalone review, report stale or missing evidence to the delivery owner.

Build with:

~~~shell
node "<subskill>/scripts/build.mjs" "<architecture.json>" "<output/index.html>"
node "<subskill>/scripts/build.mjs" --check "<output/index.html>"
~~~

## Input

Use the task's workflow evidence path as the workflow input. The map checks the declared change list against the whole approved scope and displays a candidate fingerprint. Use its qualityDigest as the shared task candidate identity and its map digest to verify additional source context. [Candidate evidence](../../references/workflow-evidence.md#candidate-and-quality).

| Field | Shape |
|---|---|
| task, plan, title, summary | Task ID, approved plan reference, heading, and what the reviewer needs to understand |
| workflow | Worktree-relative JSON receipt for the approved task. Older inputs can still build maps from their listed paths. |
| candidateView | Optional commit for an adopted local handoff commit. The default is worktree. |
| changes | Task-owned {path, status} entries with added, modified, or deleted relative to the saved starting state |
| nodes | {id, kind, title, summary} with kind component or file. File nodes also give path and the owning component ID. |
| edges | {from, to, label, confidence, source}. Confidence is confirmed or unverified. Confirmed relationships include a source object with path and positive line. |
| entryPoints | Node IDs that start a useful walkthrough |
| coverage | Plain-text notes on relevant boundaries, evidence gaps, or omitted paths |

Use repository-relative source paths and stable node IDs. Include surrounding components as context and keep the detailed graph scoped to the evidence reviewers need. The builder reads the Git base and hashes the listed changes and current graph evidence files. A deleted change records absence. Retain the linked exact snapshot alongside the written brief.
