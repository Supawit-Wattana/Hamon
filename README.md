# ![Hamon Overdrive](docs/assets/hamon-overdrive.png)

Hamon Overdrive guides coding agents from a human-reviewed roadmap through plan approval, test-first implementation, and verified Git handoff.

**v0.1.0-beta** · [Release notes](CHANGELOG.md#v010-beta)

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

Pass `--agent` to install into your harness’s skill catalog. Each directory below gets a complete `overdrive/` package, including the bundled adapters. The project paths are relative to the directory passed to `--project`.

| Harness | `--agent` | Account skills directory | Project skills directory | Covered edit tools |
| --- | --- | --- | --- | --- |
| [Codex](https://learn.chatgpt.com/docs/build-skills) | `codex` | `~/.agents/skills` | `.agents/skills` | `apply_patch` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `claude-code` | `~/.claude/skills` | `.claude/skills` | `Edit`, `Write`, `NotebookEdit` |
| [Pi](https://docs.pi.dev/latest/skills) | `pi` | `~/.pi/agent/skills` | `.pi/skills` | `edit`, `write` |
| [oh-my-pi](https://github.com/can1357/oh-my-pi/blob/main/docs/config-usage.md) | `oh-my-pi` | `~/.omp/agent/skills` | `.omp/skills` | `edit`, `write`, `apply_patch` with identifiable local paths |
| [Hermes Agent](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills#project-local-skills) | `hermes` | `$HERMES_HOME/skills` | `.hermes/skills` | Local `write_file`, `patch` |
| [oh-my-hermes](https://github.com/rlaope/oh-my-hermes/blob/main/docs/AGENT-BOARD.md) | `oh-my-hermes` | Executing Hermes profile’s `skills/` | `.hermes/skills` | Local Hermes `write_file`, `patch` |

Hermes defaults to `~/.hermes` on macOS and Linux and `%LOCALAPPDATA%\hermes` on Windows. For project installs, use the Git worktree root and run `hermes skills trust /path/to/project` in the executing profile after reviewing the skill. If oh-my-hermes delegates to a different harness, install for that executor. [Hermes project trust](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills#trusting-a-project)

Use `$overdrive wizard` to check the active installation or `$overdrive wizard setup pi` to register a guardrail in a specific harness. The installer copies the skill and its adapters. Wizard covers hook registration and trust. [Overdrive Wizard](skills/overdrive/subskills/overdrive-wizard/SKILL.md) · [Adapter registration and worktree setup](skills/overdrive/references/guardrail-hook.md)

## Install

The installer fetches `main` over HTTPS by default and works without GitHub credentials. Each example removes its temporary installer when it exits. Substitute the `--agent` value for the harness you use. `--harness` is an alias. Omitting the selector uses the shared `.agents/skills` directory at the chosen scope.

### Install the beta

For a pinned install, download the installer from the beta tag and pass the same tag to `--ref`. This example installs the beta in the current project for Codex.

~~~sh
(
  hamon_installer=$(mktemp "${TMPDIR:-/tmp}/hamon-install.XXXXXXXX") || exit 1
  trap 'rm -f -- "$hamon_installer"' EXIT
  curl -fsSLo "$hamon_installer" https://raw.githubusercontent.com/Supawit-Wattana/hamon/v0.1.0-beta/install.py &&
    python3 "$hamon_installer" --ref v0.1.0-beta --agent codex --project .
)
~~~

From an extracted source archive, run `python3 install.py --local --agent codex --project /path/to/your/project`. Add `--upgrade` to either install command to replace an existing managed copy at the same destination.

### Install for your account

Run this from any directory. This example installs in Claude Code’s account catalog.

~~~sh
(
  hamon_installer=$(mktemp "${TMPDIR:-/tmp}/hamon-install.XXXXXXXX") || exit 1
  trap 'rm -f -- "$hamon_installer"' EXIT
  curl -fsSLo "$hamon_installer" https://raw.githubusercontent.com/Supawit-Wattana/hamon/main/install.py &&
    python3 "$hamon_installer" --agent claude-code
)
~~~

### Install in one project

Run this from your project root. This example installs for Pi at `.pi/skills/overdrive`.

~~~sh
(
  hamon_installer=$(mktemp "${TMPDIR:-/tmp}/hamon-install.XXXXXXXX") || exit 1
  trap 'rm -f -- "$hamon_installer"' EXIT
  curl -fsSLo "$hamon_installer" https://raw.githubusercontent.com/Supawit-Wattana/hamon/main/install.py &&
    python3 "$hamon_installer" --agent pi --project .
)
~~~

### Install offline from a Hamon checkout

Run this from the Hamon checkout to install its copy of Overdrive for your chosen agent.

~~~sh
python3 install.py --local --agent codex
~~~

Account installs use `CLAUDE_CONFIG_DIR` for Claude Code, `PI_CODING_AGENT_DIR` for Pi, and `HERMES_HOME` for Hermes and oh-my-hermes when set. oh-my-pi honors `PI_CONFIG_DIR`, `OMP_PROFILE` (or `PI_PROFILE`), and `PI_CODING_AGENT_DIR` for its default profile. For an agent launched with a named Hermes profile, point `HERMES_HOME` to that profile directory when running the installer. Use `--dest DIR` for an explicit skills directory. [oh-my-pi profile paths](https://github.com/can1357/oh-my-pi/blob/main/docs/config-usage.md#profiles) · [Hermes profiles](https://hermes-agent.nousresearch.com/docs/user-guide/profiles)

For Git installs, use `--ref BRANCH_TAG_OR_COMMIT` to select a branch, tag, or full commit ID. Use `--repo URL_OR_PATH` to select a different Git source. Add `--help` to the `python3` line for all options.

### Update from GitHub `main`

Download the current installer and run it with `--upgrade` using the same agent, scope, and profile as the original install. The installer fetches `main` by default and reports `Already installed` when your copy matches it. For a previous shared `.agents/skills` installation, omit `--agent` to upgrade that copy in place.

**Update your account-wide install** from any directory.

~~~sh
(
  hamon_installer=$(mktemp "${TMPDIR:-/tmp}/hamon-install.XXXXXXXX") || exit 1
  trap 'rm -f -- "$hamon_installer"' EXIT
  curl -fsSLo "$hamon_installer" https://raw.githubusercontent.com/Supawit-Wattana/hamon/main/install.py &&
    python3 "$hamon_installer" --upgrade --agent claude-code
)
~~~

**Update a project-local install** from that project's root.

~~~sh
(
  hamon_installer=$(mktemp "${TMPDIR:-/tmp}/hamon-install.XXXXXXXX") || exit 1
  trap 'rm -f -- "$hamon_installer"' EXIT
  curl -fsSLo "$hamon_installer" https://raw.githubusercontent.com/Supawit-Wattana/hamon/main/install.py &&
    python3 "$hamon_installer" --upgrade --agent pi --project .
)
~~~

For a custom installation, add `--dest DIR` with the original skills directory. To upgrade from a local checkout, run `python3 install.py --local --upgrade` from that checkout and add the original agent and destination flags. If switching an existing installation to an agent’s native directory, install there and remove the old shared copy separately if it is no longer in use.

### Migrate an existing workspace

After updating the skill, open a project session with the updated Overdrive package and send `$overdrive migrate`. Run it once in each worktree with an existing `.overdrive/` workspace. The command updates the storage layout and Git ignore rules, then rebuilds the shared review page with the installed assets. Saved tasks, approvals, and frozen evidence stay at their existing paths. [Workspace migration](skills/overdrive/subskills/overdrive-migrate/SKILL.md#upgrade-the-workspace)

### Older installs and rollback

If your installation predates upgrade support and you know the original Hamon commit, use its full commit ID to adopt your unchanged copy before upgrading it to `main`.

~~~sh
(
  hamon_original_commit=PASTE_FULL_ORIGINAL_COMMIT_ID
  hamon_installer=$(mktemp "${TMPDIR:-/tmp}/hamon-install.XXXXXXXX") || exit 1
  trap 'rm -f -- "$hamon_installer"' EXIT
  curl -fsSLo "$hamon_installer" https://raw.githubusercontent.com/Supawit-Wattana/hamon/main/install.py &&
    python3 "$hamon_installer" --upgrade --ref "$hamon_original_commit" &&
    python3 "$hamon_installer" --upgrade
)
~~~

For a project-local or custom install, pass the same `--project PATH` or `--dest DIR` to both invocations. If you installed from a different Git source, pass `--repo URL_OR_PATH` to the adoption invocation. A branch or tag that still points to the original commit also works. If the original source is unavailable or you edited the installed files, move the existing `overdrive` directory aside, install from `main`, and carry your edits forward manually.

When the installer replaces a managed copy, it prints a `Rollback backup` path. To restore that version, move the newer `overdrive` directory aside and return the backup `overdrive` directory to its original location.

### Uninstall

If you registered a Hamon hook, extension, or plugin, remove its registration before uninstalling the package. [Remove a harness registration](skills/overdrive/references/guardrail-hook.md#remove-a-registration)

Use the current installer with `--uninstall` and the original agent, scope, and profile. This example removes a Claude Code account install.

~~~sh
(
  hamon_installer=$(mktemp "${TMPDIR:-/tmp}/hamon-install.XXXXXXXX") || exit 1
  trap 'rm -f -- "$hamon_installer"' EXIT
  curl -fsSLo "$hamon_installer" https://raw.githubusercontent.com/Supawit-Wattana/hamon/main/install.py &&
    python3 "$hamon_installer" --uninstall --agent claude-code
)
~~~

Use the flags for the destination you originally installed into.

| Installation | Arguments to pass after the script path |
| --- | --- |
| Account install for a specific agent | `--uninstall --agent AGENT`, with the original profile environment if applicable |
| Project install for a specific agent | `--uninstall --agent AGENT --project /path/to/project` |
| Shared `.agents/skills` install | `--uninstall` for the account, or `--uninstall --project /path/to/project` for a project |
| Custom skills directory | `--uninstall --dest /path/to/skills`, using the directory that contains `overdrive` |

With a local checkout of Hamon, run `python3 /path/to/hamon/install.py` with those arguments. The uninstall operation works offline. To remove a shared installation reached through a symlink, use `--dest` with the resolved skills directory.

The command removes a managed package whose files match its installation receipt. Move modified or older unmanaged copies aside to preserve their files. The package is separate from workspace records in `.overdrive/`, harness settings, other skills, and rollback backups. [Project uninstall example](docs/usage-examples.md#uninstall-from-one-project)

## Quickstart

Open an agent session at the root of your Git project after installing Overdrive. Make Floorplan available in the harness before implementation. [Installation](#install) · [Floorplan setup](skills/overdrive/references/companions.md#required-floorplan-in-implementation)

1. Send `$overdrive init` to prepare the `.overdrive/` workspace.
2. Send `$overdrive groom Add CSV export to the report`. Review the interactive roadmap, its acceptance criteria, and the Approve and Quality rules. Accept the exact roadmap version before planning.
3. Send `$overdrive plan REPORT-CSV`, replacing `REPORT-CSV` with the task ID from the roadmap. Review the scope, tests, and Git endpoint, then approve that plan version.
4. Send `$overdrive run REPORT-CSV` after approval. Overdrive uses Floorplan before editing, writes and runs tests first, reviews the candidate, and hands off at the agreed Git endpoint once Quality passes.
5. Send `$overdrive review` to see what finished, what is blocked, and who owns the next action. [Hamon Overdrive Review](skills/overdrive/subskills/overdrive-review/SKILL.md)

The plan defaults to a local commit. A push, pull request, or merge needs authorization for that endpoint. [Delivery workflow](skills/overdrive/references/delivery.md#plan-and-approve-gate)

## Usage

Open `.overdrive/review/index.html` to use **Hamon Overdrive Review**. The offline page brings Overview, Roadmap, Design, Architecture, and Infrastructure as Code into one workspace. Overdrive refreshes it as it records new review evidence. [Review workspace](skills/overdrive/references/workspace-review.md)

Use **Theme** in the header to choose **Light**, **Dark**, or **System default**. System default follows your device’s appearance. [Theme settings](skills/overdrive/references/workspace-review.md#theme)

Send `$overdrive <command>` as a message to your agent. In a harness without skill mentions, say `Use Overdrive <command>` and point the agent to the installed `SKILL.md` if needed. Angle brackets mark required arguments. Square brackets mark optional arguments.

| Command | What it does |
| --- | --- |
| `$overdrive help` | Lists commands and usage. |
| `$overdrive init` | Prepares and verifies project storage. |
| `$overdrive wizard [agent]` | Checks skill loading, hook registration and trust, and worktree guardrail state. |
| `$overdrive wizard setup <agent>` | Sets up the selected harness adapter and reports which checks could be verified. |
| `$overdrive groom <request>` | Researches and grooms the request, then presents the roadmap at Roadmap Review. |
| `$overdrive plan <task>` | Presents a versioned task plan and stops at the Approve gate. |
| `$overdrive run <task>` | Runs one approved task through test-first implementation, Quality, and the agreed Git handoff. |
| `$overdrive resume [task]` | Rechecks approvals and evidence, then continues from a saved checkpoint. |
| `$overdrive migrate` | Brings an existing `.overdrive/` up to the installed version and refreshes its review page. |
| `$overdrive migrate <task>` | Adopts existing work and identifies its earliest unresolved checkpoint. |
| `$overdrive status [task]` | Reports one task's checkpoint, or summarizes the current roadmap and queue when no task is given. |
| `$overdrive review [task]` | Audits the named candidate or walks through overall roadmap progress when no task is given. |

`status`, `review`, and `wizard [agent]` are read-only. `$overdrive progression review` is an alias for `$overdrive review`. Use a task ID or an unambiguous task name in commands that take a task argument. [Full command reference](skills/overdrive/references/commands.md)

## Inspirations and companions

The Hamon Overdrive name draws on Hirohiko Araki’s *JoJo’s Bizarre Adventure: Phantom Blood*. [Official episode guide](https://jojo-portal.com/en/anime/pb-bt/story/pb/)

Overdrive loads companion skills when their workflow stage calls for them. Package-local playbooks cover the optional techniques when those skills are unavailable.

| Project | Role in Overdrive | Source |
| --- | --- | --- |
| Floorplan | Required after plan approval at the start of implementation to map the codebase or build a blueprint. Its interactive maps also inspired Overdrive's roadmap and architecture viewers. | [Floorplan](https://github.com/haydenschmitty/floorplan) |
| Superpowers | Optional techniques for worktree isolation, test-driven development, debugging, code review, and verification. | [Superpowers](https://github.com/obra/superpowers) |
| pstack | Lauren Tan's `poteto-mode` offers optional investigation and diagnosis playbooks and the Hillclimb method for metric experiments. | [pstack](https://github.com/cursor/plugins/blob/main/pstack/README.md) |
| Autoresearch | Driveline's optional experiment skill helps improve an approved metric using the plan's fixed verifier and trial limit. | [Autoresearch](https://github.com/drivelineresearch/autoresearch-claude-code) |
| `grill-me` | Matt Pocock's optional interviewing skill helps resolve human-owned decisions during research and grooming. | [Matt Pocock's skills](https://github.com/mattpocock/skills) |
| Anthropic's AI-native SDLC playbook | Informs how the task record carries intent, approval decisions, verification evidence, and handoff context between stages. | [The AI-native SDLC playbook](https://claude.com/resources/articles/the-ai-native-sdlc-playbook) |

## Documentation

- [Usage examples](docs/usage-examples.md) cover the review workspace, delivery, resuming and adopting work, and harness setup.
- [Hamon Overdrive skill](skills/overdrive/SKILL.md) describes the workflow and project storage.
- [Workflow evidence](skills/overdrive/references/workflow-evidence.md) covers approvals, candidate checks, migration, and Git handoff.
- [Guardrail setup](skills/overdrive/references/guardrail-hook.md) lists supported harnesses, registration steps, and covered tools.
- [Companion skills](skills/overdrive/references/companions.md) explains where Floorplan and optional skills enter the workflow.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the repository layout, test commands, and pull request guidance.

## License

[GNU General Public License v3.0](LICENSE)
