# Gather project context

**Use for** a context-only request or the document pass after workspace readiness.

**Inputs.** Use the resolved workdir, applicable navigation instructions, and the installed workspace version check.

## Procedure

For `init`, start this pass after reporting readiness. For a standalone request, [check the workspace version](../../SKILL.md#check-the-workspace-version). Report the layout status and the saved and supported versions when available.

Inventory the root `README.md` and project instructions first, then specs, decisions, other workspace documents, and local drafts. Include saved requirements, roadmap sources, milestone checkpoints and governing plans, or legacy task records as applicable. Use the selected storage root and the project's navigation instructions; read the inventory in batches.

Skip generated pages such as `.hamon/review/index.html`, scratch inputs under `.hamon/scratch/`, install bundles, dependencies, and build output. If a task points to a relevant frozen roadmap or proof, read only the needed source or record. The generated Review page can contain the entire history and viewer code.

Report the document count and confirmed requirements, constraints, decisions, and conflicts. Cite the exact workdir-relative source paths, including the root README and any saved checkpoint used. Identify unreadable sources and their effect; missing audit material is a nonblocking warning. Continue with accessible documents and [scope any real hold](../../../spin/references/guardrails.md#scoped-holds) to its dependent action.

Context gathering is read-only. Do not create or amend a roadmap, open tasks, or generate a Roadmap Review snapshot during this pass. For context-only requests, close the summary with the next action and its owner, or state that no action is pending.

## Verify

Confirm the summary cites the relevant source paths and identifies each unreadable document and material conflict.

## Stop

Return a read-only summary. A standalone context request stops here even if a checkpoint exists.
