# Hamon

Hamon is a collection of skills for coding agents. Its first skill, **Overdrive**, guides repository work from a human-reviewed roadmap through plan approval, test-first implementation, and verified Git handoff.

- Review roadmap scope, dependencies, open decisions, and gate rules in a self-contained HTML viewer.
- Walk through the changed code, entry points, and verified relationships in an interactive architecture map.
- Resume work using approvals and test evidence tied to the reviewed candidate.
- Enable optional edit guardrails for supported agent harnesses.

## Requirements

| Use | Requirements |
| --- | --- |
| Install from a local Hamon checkout | Python 3 |
| Fetch Hamon or deliver an Overdrive task | Git |
| Build review viewers and check workflow evidence | Node.js |
| Run the Overdrive implementation stage | Floorplan available in your agent harness |
| Enforce guarded edits | Python 3 and a registered, trusted adapter in a supported harness |

## Install

From a Hamon checkout, run this command to install Overdrive at `~/.agents/skills/overdrive`.

~~~sh
python3 install.py
~~~

For a project-local installation, pass the root of an existing project. The bundled guardrail presets use this layout.

~~~sh
python3 install.py --project /path/to/project
~~~

The installer also accepts `--dest DIR` for a custom skills directory. To fetch Hamon with Git, use `--repo URL_OR_PATH` and optionally `--ref BRANCH_OR_TAG`. A standalone copy of install.py fetches Hamon from GitHub if the local package is absent.

~~~sh
python3 install.py --repo https://github.com/Supawit-Wattana/hamon.git --ref main
~~~

Use a branch or tag that contains the Overdrive package. Re-running the installer reuses a matching installation. For a different version, move the existing directory aside or choose another destination. [Installer options](install.py)

## Quickstart

Open an agent session in the project. Send `$overdrive init` to prepare workspace storage, then give Overdrive a task to groom.

~~~text
$overdrive init
$overdrive groom Add CSV export to the report
~~~

Review and accept the proposed roadmap and its gate rules. Use its task ID with `$overdrive plan <task>` to review the exact implementation plan, then use `$overdrive run <task>` after approving that plan. Overdrive verifies the candidate and hands it off at the agreed Git endpoint. Use `$overdrive migrate <task>` to bring existing work into the workflow, or `$overdrive status [task]` to check progress. [Command reference](skills/overdrive/references/commands.md)

## Documentation

- [Overdrive skill](skills/overdrive/SKILL.md) describes the workflow and project storage.
- [Workflow evidence](skills/overdrive/references/workflow-evidence.md) covers approvals, candidate checks, migration, and Git handoff.
- [Guardrail setup](skills/overdrive/references/guardrail-hook.md) lists supported harnesses, registration steps, and covered tools.
- [Companion skills](skills/overdrive/references/companions.md) explains where Floorplan and optional skills enter the workflow.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the repository layout, test commands, and pull request guidance.

## License

[GNU General Public License v3.0](LICENSE)
