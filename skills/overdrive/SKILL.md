---
name: overdrive
description: Use when setting up or upgrading Overdrive, configuring a harness, adopting work, reviewing progress, or planning, delegating, delivering, or resuming work under a human-reviewed roadmap with Approve and Quality gates.
---

# Hamon Overdrive

Follow repository instructions. Route through the [command table](references/commands.md) or [default workflow](references/commands.md#dispatch-the-default-workflow). For `status` and `resume`, start with the [checkpoint summary](references/commands.md#inspect-or-resume-a-task). Read only the procedure and evidence for the next decision.

When the user requests delegation, follow [multi-agent coordination](references/multi-agent.md) within the current command and gate rules.

## Definitions

- **Roadmap** means an implementation roadmap grounded in workspace and user context unless the user specifies another kind.
- **Paper-only** is for drafting and review. Promote through [Roadmap Review](references/grooming.md#paper-only-roadmaps) or [Approve](references/delivery.md#paper-only-plans) before execution.
- **Ready to implement** requires owner authorization, verified prerequisites, and approval of the exact delivery version.
- **Workspace owner** means the requesting user. Follow their designated reviewers and recorded Git authorization.
- **ID** means a stable Overdrive identifier. End each newly assigned ID with a short SHA-256 suffix. Follow the [naming rules](references/task-state.md#naming).

Follow the accepted roadmap, approved plan, [protected tests](references/delivery.md#test-first-implementation), and authorized Git endpoint. Stop at the command boundary and name the next action and owner.
