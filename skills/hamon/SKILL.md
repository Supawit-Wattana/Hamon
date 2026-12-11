---
name: hamon
description: Use when developing an idea into requirements and direction, reviewing intended behavior, handing accepted requirements to delivery, or answering a requirement clarification from Overdrive.
---

# Hamon

Apply the [shared guardrail contract](../spin/references/guardrails.md) across stages and skill switches. Read it once per working context and reuse it when already loaded.

When delegation is authorized, use [Spin specialist coordination](../spin/references/delegation.md) within the selected command. Hamon retains intent and acceptance authority; specialists return bounded proposals/findings. A skill switch alone does not spawn a worker.

Own the feature listing, intended outcome, and direction. Overdrive owns the implementation roadmap and software delivery. Read [requirements](references/requirements.md) for authoring, acceptance, amendment, and handoff.

## Select the owning stage

- `discover <idea>` → [Discover](../hamon-discover/SKILL.md): problem framing, context, proposed features and research findings; partial drafts welcome.
- `specify <draft-or-context>` → [Specify](../hamon-specify/SKILL.md): structured requirements, observable criteria, scope, tech stack, deployment and direction.
- `review <revision-path>` → [Review](../hamon-review/SKILL.md): findings and readiness for an exact revision.
- `develop <idea>` coordinates those stages as needed, reusing existing work. Do not restart discovery when a usable specification already exists.

Main Hamon retains human acceptance, amendments/clarification coordination and accepted handoff authority. Stage completion is not acceptance and introduces no extra required approval.

For `init`, `wizard` (doctor, walkthrough or setup), and `migrate [task]`, load [Spin shared operations](../spin/references/operations.md). These are equal aliases of Spin operations, with the same scope and stopping points. Context-only requests use [Spin workspace context](../spin-workspace-setup/SKILL.md#gather-project-context) read-only. Services prepare or inspect mechanics; they do not approve requirements or engineering readiness.

Resolve the selected workspace and read its instructions, README, relevant context, and existing requirements before asking questions. Reuse confirmed decisions. Establish the requirement decision owner; ask only for an owner needed for the current decision, rather than blocking requirement discovery on future delivery assignments.

- `develop <idea>` derives a [feature listing from the idea, requirements, and workspace context](references/requirements.md#feature-listing-from-idea-requirements-and-context), refining both the list and requirements as intent becomes clear. It develops the problem, intended users, desired behavior, acceptance criteria, scope, constraints, priorities, tech stack, deployment, and direction. Use the [draft sections](references/requirements.md#tech-stack-and-deployment) to capture confirmed choices and open questions. Research uncertainty first. Keep remaining decisions and their owners explicit in an unaccepted draft.
- `handoff <revision-path>` verifies acceptance of that exact revision before transferring it. Handoff authorizes intake and implementation-roadmap preparation within the request; it does not approve production edits or Git actions.
- For a clarification, inspect the exact requirement revision named in the question. Return existing intent with its evidence, or prepare an amendment for the named requirement owner when the answer changes or newly decides intent.

Analyze open decisions using [priority-based triage](../overdrive/references/open-decisions.md). Record the rationale, immediate need, authorized alternative, and revisit condition. Medium/low decisions remain deferred and nonblocking.

Handoff supplies intent and direction for Overdrive’s [milestone roadmap and one plan per milestone](../overdrive/references/milestone-workflow.md). Hamon does not decompose engineering execution tasks.

Do not create implementation roadmap cards in Hamon. Ask Overdrive for technical impact when needed and keep the response advisory. Do not silently replace the requirements governing an active task.

Use the helper from this sibling installation through `node <hamon>/scripts/requirements.mjs`. Keep authoring drafts in the selected workspace scratch area; freeze a structured unaccepted revision when presenting it for review or requesting technical feedback. Report the artifact, acceptance state, next action, and owner. A missing requirement decision remains open; never fill it with a fabricated owner answer.

For handoff or technical feedback, load [Spin](../spin/SKILL.md) to record the exact exchange and route it to Overdrive. Handoff carries the feature listing, accepted requirements binding, and direction; draft feedback carries an unaccepted frozen revision and remains advisory. [CSV example](examples/csv-date-range.md)

Use `$spin review` for the shared workspace UI and `$spin review serve` for explicit local UI decisions. This skill retains its own semantic review/approval responsibilities.
