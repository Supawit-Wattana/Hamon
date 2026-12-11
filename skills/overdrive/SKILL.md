---
name: overdrive
description: Use when turning accepted requirements and direction into an implementation roadmap and software, planning or resuming TDD delivery, reviewing delivery evidence, or setting up the Overdrive workspace and harness.
---

# Hamon Overdrive

Apply the [shared guardrail contract](../spin/references/guardrails.md) across stages and skill switches. Read it once per working context and reuse it when already loaded.

Own requirements-to-software delivery. [Hamon](../hamon/SKILL.md) owns idea-to-requirement work and direction. [Spin](../spin/SKILL.md) carries handoffs, clarifications, and feedback between the two. Intake consumes Hamon's feature listing derived from the idea, requirements, and context, together with accepted requirements and direction, verifies the exact accepted handoff, and reconciles included feature coverage before implementation-roadmap preparation; it does not authorize software edits.

For the first software delivery, follow the [local manual testing boundary](references/delivery.md#first-delivery-local-manual-testing).

For an agreed POC, use the [research, evidence, and decision boundaries](references/poc.md).

Apply [open-decision triage](references/open-decisions.md) before assigning a hold. Medium/low decisions are nonblocking; critical/high decisions hold only dependent actions that need an answer now and have no authorized alternative.

Use [evidence roles](references/evidence-roles.md) to ground actions and record results. Audit evidence must not block the process.

For relevant transition scenarios, failed or incomplete checks, and recovery, use [verification flow](references/verification-flow.md). Classify the observation before choosing its recovery and hold only actions that depend on the unavailable result.

Follow repository instructions. Use [command routing](references/commands.md#resolve-the-request) to select the user's operation, then [load the owning subskill](references/commands.md#load-the-owning-subskill). Keep the selected operation's authorization and stopping point when switching skills.

When improving Overdrive in the Hamon source checkout, read the root `AGENTS.md` for the workspace owner's directions.

When the user requests delegation, follow [multi-agent coordination](references/multi-agent.md) within the current command and gate rules.

For new delivery, use [milestone delivery](references/milestone-workflow.md): Groom/Grind define milestones, one approved Plan decomposes each milestone into bounded tasks, and Implement tracks TDD through that plan. Valid in-scope task refinements need no extra approval. Saved legacy task workflows retain their original meaning.

## Definitions

- **Roadmap** means an implementation roadmap grounded in workspace and user context unless the user specifies another kind.
- **Paper-only** is for drafting and review. Take a coarse roadmap through [Grind](../overdrive-grind/SKILL.md) and obtain acceptance of the exact delivery revision before planning. Promote a paper-only plan through [Approve](../overdrive-plan/references/recipes/paper-only-plan.md#paper-only-plans) before execution.
- **Ready to implement** requires owner authorization, verified prerequisites, and approval of the exact delivery version.
- **Workspace owner** means the requesting user. Follow their designated reviewers and recorded Git authorization.
- **ID** means a stable Overdrive identifier. End each newly assigned ID with a short SHA-256 suffix. Follow the [naming rules](references/task-state.md#naming).

Advance work only when its current stage is complete and the exact evidence and authorization required for the next stage are ready. New milestone work follows [milestone execution and transitions](references/milestone-workflow.md#execute-tasks-through-the-plan); saved legacy tasks follow their [task transition guardrail](references/task-state.md#stage-transitions). Ask for Roadmap Review only when its exact frozen revision is ready for the next stage. Use [focused decisions during grooming](references/roadmap-rules.md#roadmap-review) while refining it. Follow the accepted roadmap, approved plan, [protected tests](../overdrive-implement/references/recipes/test-first.md#test-first-implementation), and authorized Git endpoint. At the command boundary, [report the outcome and next action](references/task-state.md#report-the-outcome).

Workspace setup, wizard and migration are shared Spin services, exposed here as compatible `init`, `wizard` and `migrate` aliases. Use [Spin operations](../spin/references/operations.md); engineering stages stay in Overdrive.

Use `$spin review` for the shared workspace UI and `$spin review serve` for explicit local UI decisions. This skill retains its own semantic review/approval responsibilities.
