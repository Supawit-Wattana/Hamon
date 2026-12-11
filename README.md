# Hamon

**Turn ideas into software. Stay in control.**

Hamon is a set of 15 agent skills. Three workflows share the work: **Hamon** defines what to build, **Overdrive** builds and verifies it, and **Spin** carries questions and feedback between them.

[User guide](docs/user-guide.md) · [Quick start](docs/getting-started.md) · [Your workspaces](docs/your-workspace.md) · [Install](docs/installation.md)

This documentation follows the current local source checkout. Install with `--local` to use its changes. [Release history](CHANGELOG.md) records published versions and changes awaiting release.

## Skill boundaries

| Workflow | Responsibility | Supporting skills |
|---|---|---|
| Hamon | Turn the idea and project context into features, requirements, acceptance criteria and direction, including stack and deployment choices. | Discover, Specify, Review |
| Overdrive | Turn accepted requirements into milestone direction, one plan per milestone, smaller tasks, TDD and a verified local delivery. | Groom, Grind, Plan, Implement, Review |
| Spin | Carry handoffs, clarification and feedback; operate shared setup, diagnosis, migration and the review UI. | Workspace Setup, Wizard, Migrate, Review |

Questions can travel in either direction through Spin. Hamon keeps product decisions; Overdrive keeps engineering decisions. Spin records and routes the exchange.

[Hamon skill](skills/hamon/SKILL.md) · [Overdrive skill](skills/overdrive/SKILL.md) · [Spin skill](skills/spin/SKILL.md)

## Quickstart

Send these as separate messages to an agent in your target project. Replace placeholders with the exact IDs and paths it returns.

1. `$spin init` — read the project and prepare its workspace.
2. `$hamon develop <idea>` — define the features, requirements and direction. Review and accept the saved requirements.
3. `$hamon handoff <requirements-revision-path>` — transfer the accepted direction. Overdrive prepares the milestone roadmap for your review.
4. `$overdrive plan <milestone-id>` — review and approve that milestone’s plan, smaller tasks and checks.
5. `$overdrive run <milestone-id>` — follow the approved plan through implementation and verification.
6. Run the delivered software locally and report what you observed.

First delivery stays on your machine for manual testing. For Hamon development, keep source in `hamon` and run all tests and demos in `hamon-workbench`. The agent can split or reorder work within the approved plan; changed commitments need the relevant review.

Use the [user guide](docs/user-guide.md) for prompts, approval checklists and feedback examples.

New workspaces store requirements, delivery and coordination records under `.hamon/` (layout 4). Existing `.overdrive/` workspaces remain usable until explicit `$spin migrate`; Spin preserves saved evidence and approval meaning through path aliases and retains a migration backup and manifest. Installing the bundle does not migrate workspace records. [Storage and recovery](skills/spin-migrate/references/recipes/upgrade-workspace.md)

<a id="central-review-ui"></a>

## Hamon Review

Open the shared review with `$spin review serve`.

| Section | Use it to |
|---|---|
| Overview | Read current work, expand required holds, scroll work awaiting review, and browse requirements and exchanges. |
| Decisions | Inspect and record the approvals or feedback that are ready for you. |
| Requirements | Review features, behavior, acceptance criteria, scope and direction. |
| Delivery | Follow milestones in Roadmap and smaller tasks in Plan; inspect design, code, infrastructure, traceability and changes. |
| Exchanges | Read questions, responses and their next action. |

Requirements show three revisions per page; exchanges show five. Roadmap milestone details are labeled **Milestone**. Expanded exchange details use columns on desktop and stack on phones.

Use `$spin review refresh` to create a self-contained HTML snapshot for a browser or VS Code. Snapshots are read-only. The live local preview supports explicit decisions and live Git diffs. A saved approval does not run code or Git commands.

[Review instructions](docs/user-guide.md#use-hamon-review-during-the-work) · [Detailed UI reference](skills/spin-review/references/workspace-review.md)

## Requirements

Use Python 3 for a local installation. Delivery and review generation also use Git and Node.js; opening an exported snapshot needs only a browser. See the [requirements table](docs/installation.md#requirements) for the full list.

## Harness compatibility

Codex, Claude Code, Pi, oh-my-pi, Hermes Agent and oh-my-hermes have supported installation routes. See [harness paths and tool coverage](docs/installation.md#harness-compatibility).

<a id="install-the-beta"></a>
<a id="install-for-your-account"></a>
<a id="install-in-one-project"></a>
<a id="install-offline-from-a-hamon-checkout"></a>
<a id="check-the-installed-copy"></a>
<a id="update-from-github-main"></a>
<a id="migrate-an-existing-workspace"></a>
<a id="older-installs-and-rollback"></a>
<a id="uninstall"></a>

## Install

For a local checkout, select your target project:

```sh
python3 -B install.py --local --agent codex --project /path/to/project
```

Use [your workspace instructions](docs/your-workspace.md) for Hamon’s existing workbench. The [installation reference](docs/installation.md) covers other harnesses, pinned releases, account-wide installs, checks, upgrades, migration and uninstall.

## Usage

The normal path is requirements → milestone roadmap → milestone plan → task implementation → milestone review → local testing. Use the [user guide](docs/user-guide.md) for that flow and [worked examples](docs/usage-examples.md) for specific review and recovery tasks.

Older task-based projects remain supported. Their examples are labeled as legacy and keep their saved approvals and command meanings. Technical agent commands and record formats are in the [command reference](skills/overdrive/references/commands.md) and [milestone reference](skills/overdrive/references/milestone-workflow.md).

Specialist delegation uses one coordinator and optional focused workers. Spin owns the [shared coordination procedure](skills/spin/references/delegation.md) and [onboarding across all six harnesses](skills/spin/references/harness-onboarding.md); native workers retain their harness-specific tools and skill-loading behavior. The [execution contract](skills/spin/references/delegation-contracts.md) records recovery, exclusive writer ownership, signed child observations and source-result incorporation.

## Guardrails

All 15 skills share rules for authority, scope, evidence, scoped holds and truthful completion. Required edit-hook enforcement is an explicit project choice; installing or initializing Hamon does not enable it automatically. Existing approvals, required tests and delivery boundaries remain in force with or without hooks. [Customer guide](docs/user-guide.md#guardrails-and-project-settings) · [Shared contract](skills/spin/references/guardrails.md)

The agent reuses your decisions for their exact terms, keeps required verification, and continues independent authorized work around a scoped hold. Audit records help you inspect the work; a missing review page does not replace or invalidate the underlying authority and results.

## Documentation

| Read this | When you need |
|---|---|
| [Quick start](docs/getting-started.md) | The shortest path through the workflow. |
| [User guide](docs/user-guide.md) | Everyday instructions and what to review or approve. |
| [Your workspaces](docs/your-workspace.md) | This project’s local paths and source/workbench boundary. |
| [Installation](docs/installation.md) | Install, check, upgrade, migrate or remove the bundle. |
| [Worked examples](docs/usage-examples.md) | Review, clarification, feedback and recovery examples. |
| [Shared guardrails](skills/spin/references/guardrails.md) | The behavior required across all skills and the limits of automatic enforcement. |
| [Contributor guide](CONTRIBUTING.md) | Develop, build and test the skillset. |

The quick start and user guide are for any Hamon customer. [Your workspaces](docs/your-workspace.md) records this repository's local development setup. [Legacy examples](docs/legacy-task-examples.md) preserve older task workflows; [project background](docs/project-background.md) records inspirations and attribution.

## Inspirations

See [project background](docs/project-background.md) for the JoJo naming, workflow inspirations and third-party notices.

## Contributing

Use [CONTRIBUTING.md](CONTRIBUTING.md). Agent-facing `SKILL.md` files and references contain the detailed contracts needed to operate the workflow. Dated design and plan documents under `docs/superpowers/` are historical records.

## License

[GNU General Public License v3.0](LICENSE)

Native-child coverage and its release limits are documented in [multi-agent qualification](docs/multi-agent-qualification.md).
