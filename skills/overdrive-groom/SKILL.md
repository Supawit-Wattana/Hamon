---
name: overdrive-groom
description: Use when Overdrive prepares a coarse implementation roadmap from accepted requirements and direction, amends delivery roadmap terms, or resolves technical readiness during Grind.
---

# Overdrive Groom

Apply the [shared guardrail contract](../spin/references/guardrails.md) across stages and skill switches. Read it once per working context and reuse it when already loaded.

New handoffs produce [milestone roadmaps](../overdrive/references/milestone-workflow.md#ownership-and-decomposition). Define delivery direction, outcomes, scope, success conditions and milestone dependencies. Detailed execution tasks belong inside each milestone plan. Preserve saved legacy roadmap semantics.

Start with the owner's request, Hamon's feature listing from the idea, requirements, and context, the exact accepted requirements and direction, workdir context, and any saved roadmap and decisions. For new requirement discovery, load [Hamon](../hamon/SKILL.md), then use [Spin](../spin/SKILL.md) to return the accepted handoff. Preserve unchanged legacy delivery and route context-only requests before this handoff step. [Check the request](references/grooming.md#check-the-request) before loading a recipe. A context-only request uses [Workspace Setup](../spin-workspace-setup/SKILL.md#gather-project-context) and ends at its read-only summary before the ownership interview or roadmap work.

- For a new roadmap, [explore the workdir](references/grooming.md#explore-the-workdir) and read all workspace context files. Then [ask the user to clarify ownership and roles](references/grooming.md#clarify-ownership-and-roles) before [focused Grillme questions](references/grooming.md#grillme). Use [Draft a paper-only roadmap](references/recipes/paper-only-roadmap.md) and freeze the snapshot for [Grind](../overdrive-grind/SKILL.md).
- For a change to accepted roadmap terms, [amend the accepted roadmap](#amend-an-accepted-roadmap).
- When Grind reopens a blocking decision, use [Resolve a readiness decision](references/recipes/readiness-decision.md) and preserve the saved `grind` stage.

Make open decisions explicit. [Defer a decision only when the affected work can proceed](references/grooming.md#resolve-or-defer-open-decisions). Ask for Roadmap Review only when its [readiness rules](../overdrive/references/roadmap-rules.md#roadmap-review) are met. [Report the outcome](../overdrive/references/task-state.md#report-the-outcome).

## Amend an accepted roadmap

Start with the exact accepted revision and the [amendment route](../overdrive/references/commands.md#route-amendments). Reuse confirmed roles and workdir context. Research the affected criteria, gates, and dependencies. Use focused Grillme questions to resolve open decisions. Keep any affected task's saved stage while the amendment is in review.

Propose a new version in the same roadmap stream. Preserve the earlier revision and carry forward the unaffected scope, card IDs, gate rules, and links. If a changed card needs refinement, use Grind for that work before requesting review. Freeze and present the exact corrected revision through [Roadmap Review](../overdrive/references/roadmap-rules.md#roadmap-review). Stop at the outstanding decision or the command boundary after recording acceptance.

For a worked example, see the [CSV roadmap example](examples/csv-date-range.md).
