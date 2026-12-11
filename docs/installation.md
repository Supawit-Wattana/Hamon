# Install and maintain Hamon

Use this reference when installing the skill bundle, choosing a harness, checking an existing installation, upgrading or removing it. To use the changes in your local checkout, choose **Install offline from a Hamon checkout**. The older pinned beta has its own release contents.

For your local source/workbench setup, use [your workspace guide](your-workspace.md). For the daily workflow, use the [user guide](user-guide.md).

## Requirements

| Use | Requirements |
| --- | --- |
| Install from GitHub | Python 3, Git, and curl |
| Install from a local Hamon checkout | Python 3 |
| Deliver an Overdrive task | Git and Node.js. The test suite uses Node.js 24 or later. |
| Build and open review pages | Node.js for generation and a browser for the offline viewer |
| Enforce covered edits in required mode | Git, Node.js, Python 3, and an adapter loaded/trusted and verified in the actual editing session |

## Harness compatibility

Pass `--agent` to install the complete bundle into your harness’s skill catalog. `overdrive/` holds the entrypoint, verifiers, and adapters. The fifteen-skill bundle installs Hamon with Discover, Specify and Review; Overdrive with Groom, Grind, Plan, Implement and Review; and Spin with Workspace Setup, Wizard, Migrate and Review. Project paths are relative to the directory passed to `--project`.

| Harness | `--agent` | Account skills directory | Project skills directory | Covered edit tools |
| --- | --- | --- | --- | --- |
| [Codex](https://learn.chatgpt.com/docs/build-skills) | `codex` | `~/.agents/skills` | `.agents/skills` | `apply_patch` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `claude-code` | `~/.claude/skills` | `.claude/skills` | `Edit`, `Write`, `NotebookEdit` |
| [Pi](https://docs.pi.dev/latest/skills) | `pi` | `~/.pi/agent/skills` | `.pi/skills` | `edit`, `write` |
| [oh-my-pi](https://github.com/can1357/oh-my-pi/blob/main/docs/config-usage.md) | `oh-my-pi` | `~/.omp/agent/skills` | `.omp/skills` | `edit`, `write`, `apply_patch` with identifiable local paths |
| [Hermes Agent](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills#project-local-skills) | `hermes` | `$HERMES_HOME/skills` | `.hermes/skills` | Local `write_file`, `patch` |
| [oh-my-hermes](https://github.com/rlaope/oh-my-hermes/blob/main/docs/AGENT-BOARD.md) | `oh-my-hermes` | Executing Hermes profile’s `skills/` | `.hermes/skills` | Local Hermes `write_file`, `patch` |

Hermes defaults to `~/.hermes` on macOS and Linux and `%LOCALAPPDATA%\hermes` on Windows. For project installs, use the Git worktree root and run `hermes skills trust /path/to/project` in the executing profile after reviewing the skill. If oh-my-hermes delegates to a different harness, install for that executor. [Hermes project trust](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills#trusting-a-project)

Use `$spin wizard doctor` to inspect the loaded bundle, workspace layout, guardrails and specialist support. Use `$spin wizard setup --agent pi` for scoped Pi onboarding. The same forms through Hamon and Overdrive remain aliases. Adapter registration, required enforcement, specialist mappings, native worker/model changes and dispatch have separate effects and authorization. [Spin Wizard](../skills/spin-wizard/SKILL.md) · [Adapter setup](../skills/spin-wizard/references/guardrail-setup.md) · [Verification matrix](../CONTRIBUTING.md#harness-compatibility-checks)

## Guardrails after installation

Installing or upgrading the bundle does not enable required edit interception, migrate workspace records or authorize implementation. The [shared rules](../skills/spin/references/guardrails.md) apply across all 15 skills with or without hooks.

Required hook enforcement is an explicit project choice. Reuse an existing choice and preserve any standing required policy. Wizard reports configuration, actual-session loading/trust and observed enforcement separately. Missing optional hooks do not add a delivery gate; unavailable required coverage holds covered edits and their dependents. See the [customer guide](user-guide.md#guardrails-and-project-settings) for choosing setup and reading its report.

## Install

The installer fetches `main` over HTTPS by default and works without GitHub credentials. Each example removes its temporary installer when it exits. Substitute the `--agent` value for the harness you use. `--harness` is an alias. Omitting the selector uses the shared `.agents/skills` directory at the chosen scope.

### Install the beta

For a pinned install, download the installer from `v0.1.2-beta` and pass the same tag to `--ref`. This example installs into the current project for Codex. This version includes the implementation map and workflow playbooks. [Beta release notes](../CHANGELOG.md#v012-beta)

~~~sh
(
  hamon_installer=$(mktemp "${TMPDIR:-/tmp}/hamon-install.XXXXXXXX") || exit 1
  trap 'rm -f -- "$hamon_installer"' EXIT
  curl -fsSLo "$hamon_installer" https://raw.githubusercontent.com/Supawit-Wattana/hamon/v0.1.2-beta/install.py &&
    python3 "$hamon_installer" --ref v0.1.2-beta --agent codex --project .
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

Run this from your project root. This example installs the complete bundle under `.pi/skills/`, including `hamon/`, `overdrive/` and `spin/`.

~~~sh
(
  hamon_installer=$(mktemp "${TMPDIR:-/tmp}/hamon-install.XXXXXXXX") || exit 1
  trap 'rm -f -- "$hamon_installer"' EXIT
  curl -fsSLo "$hamon_installer" https://raw.githubusercontent.com/Supawit-Wattana/hamon/main/install.py &&
    python3 "$hamon_installer" --agent pi --project .
)
~~~

### Install offline from a Hamon checkout

Run this from the Hamon checkout to install its complete skill bundle for your chosen agent. For work on Hamon itself, use the [workbench installation commands](your-workspace.md#install-or-check-this-local-checkout).

~~~sh
python3 install.py --local --agent codex
~~~

Account installs use `CLAUDE_CONFIG_DIR` for Claude Code, `PI_CODING_AGENT_DIR` for Pi, and `HERMES_HOME` for Hermes and oh-my-hermes when set. oh-my-pi honors `PI_CONFIG_DIR`, `OMP_PROFILE` (or `PI_PROFILE`), and `PI_CODING_AGENT_DIR` for its default profile. For an agent launched with a named Hermes profile, point `HERMES_HOME` to that profile directory when running the installer. Use `--dest DIR` for an explicit skills directory. [oh-my-pi profile paths](https://github.com/can1357/oh-my-pi/blob/main/docs/config-usage.md#profiles) · [Hermes profiles](https://hermes-agent.nousresearch.com/docs/user-guide/profiles)

For Git installs, use `--ref BRANCH_TAG_OR_COMMIT` to select a branch, tag, or full commit ID. Use `--repo URL_OR_PATH` to select a different Git source. Add `--help` to the `python3` line for all options.

### Check the installed copy

From a Hamon source checkout, compare the project-local Codex installation with the files in that checkout.

~~~sh
python3 install.py --local --check --agent codex --project .
~~~

Use the same destination and agent or profile as the executing session. For a custom location, pass `--dest` with the parent `skills` directory of the loaded package. Omit `--local` to compare with the selected Git source and ref. The check exits successfully when the managed package matches and reports missing, stale, unmanaged, or locally changed copies without modifying them. If a managed copy is stale, use `--upgrade` in place of `--check` and reload the session. Inspect the workspace separately; [migration](#migrate-an-existing-workspace) requires an explicit request and is not needed merely to refresh the review page.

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

When you choose to migrate legacy storage, open a project session with the updated skills and send `$spin migrate` (Hamon and Overdrive aliases remain available). Spin Migrate owns the explicit move from `.overdrive/` to `.hamon/` layout 4. Run it separately in each selected worktree. A legacy-only workspace remains usable until this migration is requested. Installing or updating skills does not move saved workspace storage. [Workspace migration](../skills/spin-migrate/SKILL.md#upgrade-the-workspace)

The agent runs `node "<installed-spin-workspace-setup>/scripts/workspace.mjs" migrate`. Release an active guardrail through the owning workflow first; active writer locks block the move. Both roots or a symlink root are conflicts. Migration retains original bytes and modes, a backup under `.hamon/migrations/<migration-id>/original/`, and `manifest.json` beside it. Historical proofs and approvals continue through path aliases; their contents and digests are preserved. Unknown files are retained and reported. Keep the backup until explicit cleanup. If interrupted, the `.hamon-migration.json` journal blocks ordinary writes; run the same migration command to resume or obtain the exact recovery action. Generated Review refresh is best effort. [Transaction and recovery](../skills/spin-migrate/references/recipes/upgrade-workspace.md)

Run `$spin wizard doctor` to inspect the selected workspace root and marker compatibility. New workspaces use `.hamon/workspace.json` schema version 4; compatible legacy-only storage remains available until migration. Unsupported or invalid markers block writes. Doctor reports conflicts and interrupted migration recovery separately. Checkpoint inspection and historical evidence reads remain available where the compatibility result permits them. [Workspace version check](../skills/spin-workspace-setup/SKILL.md#check-the-workspace-version)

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

For a project-local or custom install, pass the same `--project PATH` or `--dest DIR` to both invocations. If you installed from a different Git source, pass `--repo URL_OR_PATH` to the adoption invocation. A branch or tag that still points to the original commit also works. If the original source is unavailable or you edited the installed files, move the existing Overdrive bundle aside, install from `main`, and carry your edits forward manually.

When the installer replaces a managed copy, it prints a `Rollback backup` path to the previous entrypoint. Backups live outside skill discovery. The installer also relocates verified backups from earlier versions when upgrading to the sibling layout. To restore a version, move the current bundle aside, then return every skill directory from the backup's parent to the original skills directory. For a legacy nested install, the backup contains just `overdrive/`. Reload the harness after restoring the bundle.

### Uninstall

If you registered a Hamon hook, extension, or plugin, remove its registration before uninstalling the package. [Remove a harness registration](../skills/spin-wizard/references/guardrail-setup.md#remove-a-registration)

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

The command removes the managed bundle after checking every member against its installation receipt. Move modified or older unmanaged copies aside to preserve their files. Workspace records in `.hamon/` (or legacy `.overdrive/`), harness settings, other skills, and rollback backups are stored separately. [Project uninstall example](legacy-task-examples.md#uninstall-from-one-project)

