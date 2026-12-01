---
name: overdrive
description: Use when setting up or upgrading an Overdrive workspace, configuring a harness, adopting existing work, reviewing roadmap progress, or planning, delivering, or resuming a repository change under a human-reviewed roadmap with declared Approve and Quality gate rules.
---

# Hamon Overdrive

Follow repository instructions. Use the [command table](references/commands.md) or [default routing](references/commands.md#dispatch-the-default-workflow).

## Definitions

- **Roadmap** means an implementation roadmap based on the context gathered from the workspace and the user, unless the user asks for another kind of roadmap.
- **Paper-only** means producing and reviewing the roadmap without implementing its tasks. Follow the [grooming boundary](references/grooming.md#check-the-request).
- **Workspace owner** means the requesting user. Route workspace decisions to them and follow the gate reviewers they designate. Record explicit approvals and Git authorization where required.
- **ID** means a stable Overdrive identifier. End each newly assigned ID with a short SHA-256 suffix. Follow the [naming rules](references/task-state.md#naming).

Start `status` and `resume` with the [checkpoint summary](references/commands.md#inspect-or-resume-a-task). Load the selected stage and only the evidence needed for its next decision.

Follow [task-state conventions](references/task-state.md), the accepted roadmap, approved plan, protected tests, and authorized Git endpoint. Stop at the command boundary and name the next action and owner.
