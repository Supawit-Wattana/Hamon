---
name: overdrive
description: Use when setting up or upgrading Overdrive, configuring a harness, adopting work, reviewing progress, or planning, delegating, delivering, or resuming work under a human-reviewed roadmap with Approve and Quality gates.
---

# Hamon Overdrive

Follow repository instructions. Route through the [command table](references/commands.md) or [default workflow](references/commands.md#dispatch-the-default-workflow). For `status` and `resume`, start with the [checkpoint summary](references/commands.md#inspect-or-resume-a-task). Read only the procedure and evidence for the next decision.

When improving Overdrive in the Hamon source checkout, read the root `learned.md` for the workspace owner's directions.

When the user requests delegation, follow [multi-agent coordination](references/multi-agent.md) within the current command and gate rules.

## Definitions

- **Roadmap** means an implementation roadmap grounded in workspace and user context unless the user specifies another kind.
- **Paper-only** is for drafting and review. Take a coarse roadmap through [Grind](references/grind.md#refine-a-paper-only-roadmap) and obtain acceptance of the exact delivery revision before planning. Promote a paper-only plan through [Approve](references/delivery.md#paper-only-plans) before execution.
- **Ready to implement** requires owner authorization, verified prerequisites, and approval of the exact delivery version.
- **Workspace owner** means the requesting user. Follow their designated reviewers and recorded Git authorization.
- **ID** means a stable Overdrive identifier. End each newly assigned ID with a short SHA-256 suffix. Follow the [naming rules](references/task-state.md#naming).

Promote a task only when its current stage is complete and the exact evidence and authorization required for the next stage are ready. Apply the [stage transition guardrail](references/task-state.md#stage-transitions) at every boundary. Ask for Roadmap Review only when its exact frozen revision is ready for the next stage. Use [focused decisions during grooming](references/grooming.md#roadmap-review) while refining it. Follow the accepted roadmap, approved plan, [protected tests](references/delivery.md#test-first-implementation), and authorized Git endpoint. Stop at the command boundary and name the next action and owner.
