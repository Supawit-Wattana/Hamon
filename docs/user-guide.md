# Use Hamon

Use Hamon to turn an idea into software you can run and test. This guide walks through setup, defining requirements, planning delivery, reviewing progress and giving feedback.

Hamon works with new and existing projects. Start in the project you want to build or change. If you use a pinned release, check its [release notes](../CHANGELOG.md) for the features available in that version.

## Know which skill to use

| You want to… | Use | Its responsibility |
|---|---|---|
| Explore an idea or decide what should change | Hamon | Define features, requirements, acceptance criteria, scope and direction. |
| Plan and build an accepted change | Overdrive | Build a milestone roadmap, prepare a plan, implement smaller tasks and verify the result. |
| Carry a question or feedback between them | Spin | Keep the question, answer, affected work and next action together. |
| Open the shared review UI or check workspace setup | Spin | Operate the review and workspace services. |

Hamon has Discover, Specify and Review skills. Overdrive has Groom, Grind, Plan, Implement and Review. Spin provides Workspace Setup, Wizard, Migrate and Review. The main skill brings in the supporting skills it needs.

Commands beginning with `$hamon`, `$overdrive` and `$spin` are **messages to your agent**, not terminal commands. Send them one at a time. Use the exact IDs and paths the agent returns; you do not need to write the underlying JSON records yourself.

## 1. Set up your project

Install the complete Hamon skill bundle for your AI coding agent. Follow the [installation instructions](installation.md#install-in-one-project), choose the appropriate [agent integration](installation.md#harness-compatibility), and reload the agent's skill catalog after installation or an update.

Open an agent session in your project's root folder, then send:

```text
$spin init
```

The agent reads the existing project, prepares its local `.hamon/` workflow records and reports what is ready. New projects use layout 4 with separate requirements, delivery and coordination folders. A legacy-only `.overdrive/` workspace stays usable until you ask `$spin migrate`; setup does not move saved evidence. Follow your project's instructions for source changes and testing. If setup needs attention:

```text
$spin wizard doctor
```

Ask the agent to use existing context and decisions before asking you to repeat them.

## 2. Explain what you want to build

Describe the intended users, the problem and a useful first outcome. Adapt this prompt to your project:

```text
$hamon develop I want to build or improve <product or feature> for <users>.
The problem is <problem>. A useful first result would let users <outcome>.
Read the existing project context and reuse what already works. Help me define
the features, requirements, technology choices and delivery direction.
Keep the first delivery local so I can test it on my machine.
```

This is an example request, not a statement that the work has been approved or built.

Hamon should give you a feature list based on the idea, requirements and project context, with:

- The problem, intended users and desired outcome.
- Behavior you can observe and acceptance criteria you can check.
- What is included, what is excluded and what must keep working.
- Tech stack and deployment direction, including choices still open.

Research or a small proof of concept can help answer an unclear product, architecture or design question. Agree what it should establish and where it should stop. Its findings help you choose a direction.

## 3. Review requirements and milestone direction

Open the review UI:

```text
$spin review serve
```

In **Requirements**, read the proposed features, behavior, criteria, scope and direction. Accept the saved revision when it matches what you want.

```text
$hamon handoff <requirements-revision-path>
```

Hamon passes the accepted requirements, features and direction to Overdrive through Spin. Overdrive then prepares the milestone roadmap. If you are starting Overdrive separately, use `$overdrive intake <acceptance-path>` with the acceptance record the agent provides.

In **Delivery → Roadmap**, review how the milestones reach your intended result. A milestone describes a delivery outcome and its dependencies. Accept the saved roadmap when that direction is right.

## 4. Approve a plan, then let it run

```text
$overdrive plan <milestone-id>
```

There is **one current approved plan per milestone**. Its smaller tasks normally cover 1–60 minutes of active work each. Waiting for an answer does not count as active work.

Before approving, check:

- The outcome and scope match the accepted requirements.
- The tasks and dependencies make sense.
- The tests cover normal use, important boundaries and failures.
- Required design decisions are included.
- The first result will run locally, with clear manual test instructions.

```text
$overdrive run <milestone-id>
```

Overdrive works through the plan using test-driven development (TDD): demonstrate the expected test failure, make the change, then verify that it passes. It must keep existing tests meaningful and use results from the version being delivered. It checks the whole milestone before handoff.

The agent may split remaining work or reorder independent tasks within the approved plan. That does not need another approval. A change to the agreed behavior, scope, required checks or delivery endpoint goes back to the relevant review.

### What you approve

| Decision | What you are agreeing to |
|---|---|
| Requirements acceptance | The saved behavior, criteria, scope and direction match your intent. |
| Roadmap acceptance | The milestones provide the right delivery direction. |
| Plan approval | The milestone's scope, tasks, checks and delivery terms are suitable. |
| Design or Quality decision | The specific review assigned to you by that plan. These are conditional, not extra approvals for every task. |

Use the live UI or give the agent an explicit decision for the saved revision. In the UI, identify the named decision owner and give your reason. Viewing a page is separate from approving it. Approval does not itself run code, commit changes or deploy anything.

## Use Hamon Review during the work

| Section | What to look for |
|---|---|
| **Overview** | Current work, the next action and independent ready tasks. Expand **Required holds** for details. **Needs review** scrolls vertically and supports keyboard scrolling. |
| **Decisions** | Approvals ready for you, questions needing attention, optional feedback and decision history. |
| **Requirements** | Features, behavior, criteria and direction. Three revisions appear per page. |
| **Delivery** | Milestone direction in **Roadmap**; smaller tasks and progress in **Plan → Tasks**. Use the other views for design, architecture, infrastructure, traceability and code changes. |
| **Exchanges** | Questions and responses between Hamon and Overdrive. Five exchanges appear per page, with search and filters. |

Requirements and exchanges have separate page controls. Exact requirement links open the right revision, including on a later page. Exchange details group the next action, affected work and decision context; these columns stack on smaller screens. Full supporting records are under **Evidence**.

In Roadmap, the **Milestone** inspector shows the selected milestone. In Plan, select a task to inspect its work and checks. **Document**, **Source**, **Compare** and history let you review saved plan versions. Only graph views have map controls.

Use the theme menu for System default, Light or Dark. On narrow screens, scroll the navigation rows sideways to reach the remaining views.

### Live review or saved HTML?

- `$spin review serve` starts the local interactive preview for decisions and live Git diffs.
- `$spin review refresh` creates a read-only snapshot at the path the agent returns: `.hamon/review/index.html` for layout 4, or `.overdrive/review/index.html` for compatible legacy-only storage. Open that single HTML file in a browser or VS Code.
- `$spin review` asks the agent to inspect the shared review.

A snapshot does not need Vite or a running server. Refresh it after the agent regenerates the file. The live UI records the local operator's stated decision owner; it is not a separate multi-user sign-in system.

## 5. Test the result and give feedback

The first delivery runs on your machine. Ask for the setup and start/stop commands, the local URL or CLI, test steps, expected results and known limits.

Follow the manual steps agreed for your product. Check its main user journeys, the expected results, and any important boundaries or failure cases listed in the plan. Record the version you tested so feedback can be linked to the right delivery.

```text
I tested <candidate or handoff ID> using <command or URL>.
Steps: <what I did>.
Expected: <the agreed behavior>.
Observed: <what happened, including any error or screenshot>.
Result: <passed or failed for these steps>.
```

Your manual testing stays pending until you report it. Automated checks do not establish your acceptance. Any demo or sample data is an example, separate from your project's actual progress and test results.

If the software fails an unchanged requirement, Overdrive handles the correction. If you want different behavior, Hamon updates the requirement and Spin carries it back. **Request changes** records feedback; it does not mean the change is already implemented. A later commit, push, merge or deployment follows its separately approved scope.

## When work pauses or a question appears

Ask for the next action, who owns it, and which work can continue.

- Medium/low decisions remain visible and do not block work.
- Critical/high decisions hold affected work only when the answer is needed now and there is no approved alternative. Independent work continues.
- A stale review page or missing audit summary is a nonblocking warning. The agent can share the underlying records and results directly; repairing the page is not a prerequisite for independent work. Required approvals and test results still matter.
- If a decision submission loses its response, use **Recover recorded result** instead of submitting a different decision.
- To continue implementation, use `$overdrive resume <milestone-id>`. To continue a question, use `$spin resume <exchange-id>`.

You can request `$overdrive status <milestone-id>` or `$spin status` at any time. The agent should read the saved state and keep completed work. Ask explicitly if you want multiple agents working on the task.

## Guardrails and project settings

Hamon's shared rules protect your accepted scope, decisions and actual results. They apply across all three workflows: reuse existing approvals, keep required checks, report what really happened, and pause only work that depends on a missing prerequisite. Optional decisions and a stale review page do not stop independent work.

You should see the same behavior when the agent switches skills: it keeps your accepted direction, resumes saved work and asks again only for a missing or changed decision. Approval of one saved revision applies to its exact terms. A worker's completion message or a review badge does not supply your decision or manual-test result.

### Read the agent's evidence

| Evidence | What it tells you |
|---|---|
| Action citation | Why an action is allowed or appropriate: for example, your exact accepted requirements or approved plan. |
| Action result | What actually happened for the version being tested: for example, a test outcome or your local feedback. |
| Audit record | History or a convenient view of the work: for example, the generated review page. Missing or stale audit records do not block progress. |

A required test that could not run stays unverified. The agent should explain the cause, repair it within the agreed scope where authorized, and rerun it. It should not report a pass, remove required coverage or repeat plan approval for an unchanged in-scope repair. If you specifically requested an export and it failed, that request remains unsuccessful even while other work continues.

### Choose edit-hook enforcement

Edit hooks add automatic checks before supported editing tools change files. **Required hook enforcement is a project choice.** Installing Hamon or running `$spin init` does not enable it automatically. Use `$spin wizard setup --agent <harness>` when you want help with adapter setup, and state whether the project requires interception. Existing project choices remain in force.

Ask the agent to distinguish an adapter being configured, being loaded/trusted in the actual session, and having demonstrated that it intercepts covered edits. Until those observations exist, protection remains unverified. If required protection is unavailable, covered edits wait while independent permitted work can continue. Without a required policy, optional hook setup does not hold delivery; approvals and verification still apply.

[Shared guardrail reference](../skills/spin/references/guardrails.md) · [Setup and verification](../skills/spin-wizard/references/guardrail-setup.md)

## Use specialist workers

Ask explicitly when you want delegation. For example:

```text
Use specialist workers for this milestone. Keep one implementation writer,
then review the exact candidate for correctness, security and test coverage.
```

The coordinator can use Explorer, Researcher, Author/Planner, Implementer, Reviewer and Verifier roles. Reviewer selects the needed lenses; Overdrive Plan remains responsible for test design. Spin handles shared coordination and onboarding. Assignments retain dispatch, recovery and source-result records. The coordinator verifies the actual child, instruction versions, write ownership and typed results before incorporation. Worker completion does not supply your approval or manual-test feedback. Unknown native capabilities hold only the dependent assignment; direct execution remains available.

Start onboarding with `$spin wizard setup --agent <harness>` (also available through Hamon or Overdrive). The bundle supports Codex, Claude Code, Pi, oh-my-pi, Hermes and oh-my-hermes. Wizard inspects the actual profile and maps roles to existing native workers; Pi needs its specific delegation backend identified. Setup reports installed, configured, available and verified separately. Native configuration, model changes and probe/worker dispatch retain their applicable authorization.

See [specialist coordination](../skills/spin/references/delegation.md), [role responsibilities](../skills/spin/references/specialists.md) and [harness onboarding](../skills/spin/references/harness-onboarding.md). A missing capability affects the relevant assignment; direct execution and other authorized work can continue.

## Further reading

- [Installation and updates](installation.md) — supported agents, installation choices, checks and upgrades.
- [Detailed review reference](../skills/spin-review/references/workspace-review.md) — all viewer controls.
- [Milestone reference](../skills/overdrive/references/milestone-workflow.md) — technical delivery rules and agent CLI forms.
- [Shared guardrails](../skills/spin/references/guardrails.md) — the contract used by all 15 skills.
- [Contributor guide](../CONTRIBUTING.md) — for developers who want to maintain Hamon itself.
