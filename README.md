# Hamon

Hamon is a collection of skills for coding agents. Its first skill, **Overdrive**, guides repository work from a human-reviewed roadmap through plan approval, test-first implementation, and verified Git handoff.

- Review roadmap scope, dependencies, open decisions, and gate rules in a self-contained HTML viewer.
- Walk through the changed code, entry points, and verified relationships in an interactive architecture map.
- Resume work using approvals and test evidence tied to the reviewed candidate.
- Enable optional edit guardrails for supported agent harnesses.

## Requirements

| Use | Requirements |
| --- | --- |
| Install from GitHub | Python 3, Git, and curl |
| Install from a local Hamon checkout | Python 3 |
| Deliver an Overdrive task | Git |
| Build review viewers and check workflow evidence | Node.js |
| Run the Overdrive implementation stage | Floorplan available in your agent harness |
| Enforce guarded edits | Python 3 and a registered, trusted adapter in a supported harness |

## Harness compatibility

Load Overdrive through your harness's skill catalog or point the agent to the installed `SKILL.md`. For edit guardrails, use a project-local install and register the adapter for the harness that performs the edits.

| Harness | Bundled guardrail | Covered edit tools |
| --- | --- | --- |
| Codex | `PreToolUse` hook in `.codex/hooks.json`, trusted through `/hooks` | `apply_patch` |
| Claude Code | `PreToolUse` preset loaded with `--settings` | `Edit`, `Write`, `NotebookEdit` |
| Pi | `pi-guardrail.js` loaded with `pi --extension` | `edit`, `write` |
| oh-my-pi | `omp-guardrail.js` loaded with `omp --extension` | `edit`, `write`, `apply_patch` with identifiable local paths |
| Hermes Agent | `overdrive-guardrail` plugin enabled in the active Hermes profile | Local `write_file`, `patch` |
| oh-my-hermes | Hermes plugin enabled in the profile that executes the task | Local Hermes `write_file`, `patch` |

Guardrails apply to the listed tools in configured local Git worktrees. [Adapter registration and worktree setup](skills/overdrive/references/guardrail-hook.md)

## Install

The GitHub examples fetch `main` over HTTPS without requiring GitHub credentials. Each command removes its temporary installer when it exits.

### Install for your account

Run this from any directory to install Overdrive at `~/.agents/skills/overdrive`.

~~~sh
(
  hamon_installer=$(mktemp "${TMPDIR:-/tmp}/hamon-install.XXXXXXXX") || exit 1
  trap 'rm -f -- "$hamon_installer"' EXIT
  curl -fsSLo "$hamon_installer" https://raw.githubusercontent.com/Supawit-Wattana/hamon/main/install.py &&
    python3 "$hamon_installer"
)
~~~

### Install in one project

Run this from your project root to install Overdrive at `.agents/skills/overdrive`. The bundled guardrail presets use this layout.

~~~sh
(
  hamon_installer=$(mktemp "${TMPDIR:-/tmp}/hamon-install.XXXXXXXX") || exit 1
  trap 'rm -f -- "$hamon_installer"' EXIT
  curl -fsSLo "$hamon_installer" https://raw.githubusercontent.com/Supawit-Wattana/hamon/main/install.py &&
    python3 "$hamon_installer" --project .
)
~~~

### Install offline from a Hamon checkout

Run this from the Hamon checkout to install its copy of Overdrive at `~/.agents/skills/overdrive`.

~~~sh
python3 install.py --local
~~~

Use `--dest DIR` for a custom skills directory. For Git installs, use `--ref BRANCH_OR_TAG` to select a ref or `--repo URL_OR_PATH` to use a different Git source. Add `--help` to the `python3` line for all options.

Re-running the installer reuses a matching installation. For a different version, move the existing directory aside or choose another destination.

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
