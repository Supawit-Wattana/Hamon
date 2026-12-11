# Quick start with Hamon

Use this page for the short route from an idea to a local result. The [user guide](user-guide.md) explains what to review at each step; the [installation reference](installation.md) covers the supported agents.

## Prepare the workspace

Install the bundle and open an agent session in the project you want to build or change. When developing Hamon itself, follow [the source/workbench boundary](your-workspace.md).

Send:

```text
$spin init
```

If setup needs attention, send `$spin wizard doctor`.

Initialization prepares workflow storage; it does not approve delivery or enable required edit hooks. Existing project policies still apply. [Guardrails and project settings](user-guide.md#guardrails-and-project-settings)

## Define the change

```text
$hamon develop Help me build or improve <product or feature> for <users>.
Read the current project first, reuse working behavior, and propose the
features, requirements, tech stack and delivery direction. Keep the first
result local for manual testing on my machine.
```

Review **Requirements** in `$spin review serve`. Accept the saved revision when its behavior, scope and criteria match what you want.

## Hand off and plan

Send these at the relevant step, using the paths and IDs the agent returns:

```text
$hamon handoff <requirements-revision-path>
```

Overdrive prepares the milestone roadmap from the accepted handoff. Review and accept that exact direction, then ask for a plan:

```text
$overdrive plan <milestone-id>
```

Approve one plan for that milestone, including its smaller tasks, tests and local delivery terms.

## Build and review

```text
$overdrive run <milestone-id>
```

Overdrive implements and verifies the tasks through the plan. It may refine tasks within the agreed scope without another plan approval. Changed commitments go back to the relevant review.

The agent should reuse your existing decisions, keep required tests, and report actual results. A deferred optional question or stale review page does not stop independent authorized work.

Use **Delivery → Roadmap** for milestone direction and **Plan → Tasks** for task progress. Spin carries any requirement questions or technical feedback between the workflows.

## Test locally

Run the candidate with the instructions the agent supplies. Report your steps, expected behavior and actual result. Your manual testing stays pending until you report it.

For a saved review you can open without a server, send `$spin review refresh`. For decisions and live Git diffs, use `$spin review serve`.

[Continue with the user guide](user-guide.md) · [Worked examples](usage-examples.md)
