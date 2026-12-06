# ![Hamon Overdrive](docs/assets/hamon-overdrive.png)

Hamon Overdrive guides coding agents from a human-reviewed roadmap through plan approval, test-first implementation, and verified Git handoff.

**Pinned beta v0.1.2-beta** · [Release notes](CHANGELOG.md#v012-beta) · [Pinned installation](#install-the-beta)

This README describes the current source checkout. See [Unreleased](CHANGELOG.md#unreleased) for changes after the pinned beta.

- Groom a coarse roadmap with an inline Mermaid diagram, then refine its cards in Grind. Review the exact delivery roadmap and approve the task plan, tests, and Git endpoint before editing.
- Build a pre-edit implementation map, verify RED, and protect existing tests. Check the exact candidate and its review before Git handoff.
- Review roadmaps, plans, System Design, architecture, and infrastructure in one offline workspace. Follow code back to its bound design, roadmap criteria, and approved paths. Open the local preview to follow live Git changes.
- Resume from a saved checkpoint with evidence links and pending recurrence alerts. Use the opt-in compact view for smaller context windows. Enable project-level guardrails for supported editing tools.

## Requirements

| Use | Requirements |
| --- | --- |
| Install from GitHub | Python 3, Git, and curl |
| Install from a local Hamon checkout | Python 3 |
| Deliver an Overdrive task | Git and Node.js. The test suite uses Node.js 24 or later. |
| Build and open review pages | Node.js for generation and a browser for the offline viewer |
| Enforce covered edits in required mode | Git, Node.js, Python 3, and a registered and trusted adapter |

## Harness compatibility

Pass `--agent` to install the complete bundle into your harness’s skill catalog. `overdrive/` holds the entrypoint, verifiers, and adapters. The eight stage skills are installed beside it. Project paths are relative to the directory passed to `--project`.

| Harness | `--agent` | Account skills directory | Project skills directory | Covered edit tools |
| --- | --- | --- | --- | --- |
| [Codex](https://learn.chatgpt.com/docs/build-skills) | `codex` | `~/.agents/skills` | `.agents/skills` | `apply_patch` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `claude-code` | `~/.claude/skills` | `.claude/skills` | `Edit`, `Write`, `NotebookEdit` |
| [Pi](https://docs.pi.dev/latest/skills) | `pi` | `~/.pi/agent/skills` | `.pi/skills` | `edit`, `write` |
| [oh-my-pi](https://github.com/can1357/oh-my-pi/blob/main/docs/config-usage.md) | `oh-my-pi` | `~/.omp/agent/skills` | `.omp/skills` | `edit`, `write`, `apply_patch` with identifiable local paths |
| [Hermes Agent](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills#project-local-skills) | `hermes` | `$HERMES_HOME/skills` | `.hermes/skills` | Local `write_file`, `patch` |
| [oh-my-hermes](https://github.com/rlaope/oh-my-hermes/blob/main/docs/AGENT-BOARD.md) | `oh-my-hermes` | Executing Hermes profile’s `skills/` | `.hermes/skills` | Local Hermes `write_file`, `patch` |

Hermes defaults to `~/.hermes` on macOS and Linux and `%LOCALAPPDATA%\hermes` on Windows. For project installs, use the Git worktree root and run `hermes skills trust /path/to/project` in the executing profile after reviewing the skill. If oh-my-hermes delegates to a different harness, install for that executor. [Hermes project trust](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills#trusting-a-project)

Use `$overdrive wizard doctor` to check the loaded bundle, workspace layout, guardrails, and multi-agent support. Run `$overdrive wizard setup --agent pi` to configure the Pi adapter and decide whether to enable the bundled multi-agent playbook for the selected harness, profile, and worktree. Registration, trust, and live verification depend on the executing session. [Overdrive Wizard](skills/overdrive-wizard/SKILL.md) · [Adapter setup](skills/overdrive-wizard/references/guardrail-setup.md) · [Verification matrix](CONTRIBUTING.md#harness-compatibility-checks)

## Install

The installer fetches `main` over HTTPS by default and works without GitHub credentials. Each example removes its temporary installer when it exits. Substitute the `--agent` value for the harness you use. `--harness` is an alias. Omitting the selector uses the shared `.agents/skills` directory at the chosen scope.

### Install the beta

For a pinned install, download the installer from `v0.1.2-beta` and pass the same tag to `--ref`. This example installs into the current project for Codex. This version includes the implementation map and workflow playbooks. [Beta release notes](CHANGELOG.md#v012-beta)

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

### Check the installed copy

From a Hamon source checkout, compare the project-local Codex installation with the files in that checkout.

~~~sh
python3 install.py --local --check --agent codex --project .
~~~

Use the same destination and agent or profile as the executing session. For a custom location, pass `--dest` with the parent `skills` directory of the loaded package. Omit `--local` to compare with the selected Git source and ref. The check exits successfully when the managed package matches and reports missing, stale, unmanaged, or locally changed copies without modifying them. If a managed copy is stale, use `--upgrade` in place of `--check`, reload the session, and [migrate the workspace](#migrate-an-existing-workspace).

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

After updating the skill, open a project session with the updated Overdrive package and send `$overdrive migrate`. Run it once in each worktree with an existing `.overdrive/` workspace. The command updates the storage layout and Git ignore rules, then rebuilds the shared review page with the installed assets. Saved tasks, approvals, and frozen evidence stay at their existing paths. [Workspace migration](skills/overdrive-migrate/SKILL.md#upgrade-the-workspace)

Run `$overdrive wizard doctor` to compare the installed skill's supported layout with `.overdrive/workspace.json`. For an older layout, run `migrate`. For a newer layout, load a compatible skill. For an invalid marker, restore a valid marker before writing. Existing workspaces without a marker are recognized as legacy and get one after successful `init` or `migrate`. Checkpoint inspection and historical evidence reads remain available when an incompatible layout blocks record writes, live approval, and Review refresh. [Workspace version check](skills/overdrive-workspace-setup/SKILL.md#check-the-workspace-version)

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

If you registered a Hamon hook, extension, or plugin, remove its registration before uninstalling the package. [Remove a harness registration](skills/overdrive-wizard/references/guardrail-setup.md#remove-a-registration)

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

The command removes the managed bundle after checking every member against its installation receipt. Move modified or older unmanaged copies aside to preserve their files. Workspace records in `.overdrive/`, harness settings, other skills, and rollback backups are stored separately. [Project uninstall example](docs/usage-examples.md#uninstall-from-one-project)

## Quickstart

Open an agent session at the root of your Git project after installing Overdrive. The bundle includes the entrypoint, eight sibling skills, and the map builder. Each sibling links to its recipes and worked examples. [Installation](#install) · [Worked examples by skill](docs/usage-examples.md#worked-examples-by-skill)

1. Send `$overdrive init` to prepare the `.overdrive/` workspace, report readiness, and gather context from existing project documents.
2. Send `$overdrive groom Add CSV export to the report`. Overdrive prepares a coarse paper-only roadmap and Mermaid diagram for refinement.
3. Send `$overdrive grind --save` to refine every card. Resolve any readiness decisions in Groom and continue Grind. Review and accept the exact delivery roadmap when it is ready for Plan. [Grind](skills/overdrive-grind/references/recipes/refine-roadmap.md#refine-a-paper-only-roadmap)
4. Send `$overdrive plan <task-id>` with the ID from the promoted roadmap. Review any required Design revision. Then approve the exact plan, named tests, checks, and Git endpoint.
5. Send `$overdrive run <task-id>` after approval. Overdrive verifies the pre-edit Blueprint, records RED before changing production code, and checks the exact candidate and Architecture review before handoff. When Quality requires your decision, review that candidate and record your decision.
6. Send `$overdrive review` to see what finished, what is blocked, and who owns the next action. [Hamon Overdrive Review](skills/overdrive-review/SKILL.md)

The plan defaults to a local commit. A push, pull request, or merge needs authorization for that endpoint. [Delivery workflow](skills/overdrive-plan/references/recipes/delivery-plan.md#plan-and-approve-gate)

## Usage

Open `.overdrive/review/index.html` for **Hamon Overdrive Review**. History groups saved revisions by roadmap stream, task, or infrastructure stack. The theme follows the system by default and also supports Light and Dark. [Review workspace](skills/overdrive-review/references/workspace-review.md)

| Tab | What to review |
| --- | --- |
| **Overview** | The current checkpoint, work awaiting review, open decisions and issues, and the worktree change count. |
| **Roadmap** | Acceptance criteria, task dependencies, scope, and declared Approve and Quality rules for the selected round. |
| **Plan** | The exact draft and its approval evidence. Use **Document**, **Contents**, and **Source** to read it, or **Compare** to inspect another version. |
| **Design** | A System Design map with data contracts, named flows, requirements traceability, and planned suites with cases, scenarios, and test type badges. |
| **Architecture** | The pre-edit **Blueprint**, saved candidates, and changed-file trees. Select a code card and open **Traceability** to follow its exact Design and roadmap links and inspect the approved paths. |
| **Infrastructure** | Terraform resource context from state, then plan, then AST. Review planned actions and readiness from a plan, or declarations and explicit dependencies from local Terraform source. [Infrastructure examples](docs/usage-examples.md#review-infrastructure-changes) |
| **Traceability** | Follow requirements and scope through the selected roadmap, plan, and Design to saved code and Terraform evidence. |
| **Changes** | Staged, unstaged, untracked, and conflicted paths in a folder tree. Expand a file in the [local preview](skills/overdrive-review/references/workspace-review.md#follow-git-changes-live) to see its diff. |

Use **Compare** on a map to highlight added, edited, and deleted items and connections. Select a deleted card to inspect its baseline evidence. [CSV reviewer walkthrough](docs/usage-examples.md#trace-a-csv-date-range-change)

Overdrive keeps task records and durable evidence in `.overdrive/tasks/` and `.overdrive/evidence/`. Temporary work goes in `.overdrive/scratch/`. The generated viewer, scratch files, and active guardrail state are local to the worktree. A fresh session reads the active command and checkpoint first, then opens the evidence it needs. [Storage and handoff](skills/overdrive/references/task-state.md)

Agents publish Roadmap and Plan revisions and update checkpoints through the JSON CLI. At Quality → Handoff, Overdrive exports `.overdrive/review/handoff/<TASK-ID>.md` for local use. [Review write commands](skills/overdrive-review/references/review-cli.md#update-review-records)

Send `$overdrive <command>` as a message to your agent. In a harness without skill mentions, say `Use Overdrive <command>` and point the agent to the installed `SKILL.md` if needed. Angle brackets mark required arguments. Square brackets mark optional arguments.

For a context-only start, send `overdrive start with current workspace's context files`. Overdrive checks the layout, reads the root README, project documents, saved roadmaps, and task records, and stops at a read-only summary with workdir-relative source links. Generated Review pages and scratch inputs are outside this pass. [Workspace Setup](skills/overdrive-workspace-setup/SKILL.md#gather-project-context)

`$overdrive` is the entrypoint. It loads the eligible sibling skill from the same installation. `resume` reads the checkpoint first, so it can load Groom to resolve a decision while the saved stage stays at Grind. Harnesses can read the sibling's `SKILL.md` when native invocation is unavailable. Direct stage invocations use the same readiness and approval checks. [Command and checkpoint routing](skills/overdrive/references/commands.md#load-the-owning-subskill)

| Command | What it does |
| --- | --- |
| `$overdrive help` | Lists commands and usage. |
| `$overdrive init` | Prepares project storage, reports readiness, then reads and summarizes existing project documents. |
| `$overdrive wizard doctor [agent] [--task <id>]` | Diagnoses the loaded skill, tools, layout compatibility, instructions, guardrails, delegation, and task readiness. `$overdrive wizard [agent]` is an alias. |
| `$overdrive wizard walkthrough [stage] [--task <id>]` | Guides you through what to send, what to inspect, and when to decide. Ask for one step at a time when learning the workflow. |
| `$overdrive wizard setup --agent <name>` | Sets up the selected adapter and appends or creates the project’s `AGENTS.md` block. Offers playbook opt-in and worker model changes separately. The positional form remains an alias. |
| `$overdrive groom <request>` | Researches a new request and freezes a coarse paper-only roadmap for Grind. It can also prepare a correction to an accepted roadmap. Context-only work ends with a summary. |
| `$overdrive grind [task or topic] [--save]` | Refines every paper-only roadmap card or researches a standalone gap. Add `--save` to save a refinement draft or research findings for review. |
| `$overdrive wrap-up [task] [--save]` | Previews reusable lessons with evidence. Add `--save` to record them in `.overdrive/learnings.md`. |
| `$overdrive plan <task>` | Presents a versioned task plan and stops at the Approve gate. |
| `$overdrive run <task>` | Runs one approved task through test-first implementation, Quality, and the agreed Git handoff. |
| `$overdrive resume [task]` | Rechecks the saved checkpoint and routes changed terms to their owning review. Resumes a pending Handoff from its saved candidate, commit, and checks. |
| `$overdrive multi-agent <request>` | Uses native delegation for the selected Overdrive command, with one coordinator and the usual approval boundaries. |
| `$overdrive migrate` | Brings an existing `.overdrive/` up to the installed version and refreshes its review page. |
| `$overdrive migrate <task>` | Adopts existing work and identifies its earliest unresolved checkpoint. |
| `$overdrive status [task]` | Reports one task's checkpoint, or summarizes the current roadmap and queue when no task is given. |
| `$overdrive review refresh` | Rebuilds the shared review UI from saved evidence and reports warnings. [Agent CLI](skills/overdrive-review/references/review-cli.md#refresh-the-review-page) |
| `$overdrive review [task]` | Audits the named candidate or walks through overall roadmap progress when no task is given. |

`status`, `review [task]`, Wizard doctor and walkthrough, and `grind` and `wrap-up` without `--save` are read-only. `review refresh` rebuilds the generated page. `$overdrive progression review` is an alias for `$overdrive review`. Use an exact task ID for Wizard’s `--task` option. Other task commands also accept an unambiguous task name. [Full command reference](skills/overdrive/references/commands.md)

When you change accepted requirements, scope, or gate rules, Overdrive holds affected unfinished work at its saved stage and sends the amendment to Roadmap Review. A change confined to approved plan terms goes to Approve. Use the task ID returned by Overdrive. New Hamon-assigned IDs have a short SHA-256 suffix, and imported or previously saved IDs keep their spelling. [Amendment routing](skills/overdrive/references/commands.md#route-amendments) · [Naming](skills/overdrive/references/task-state.md#naming)

For example, `$overdrive multi-agent resume REPORT-CSV` delegates the next eligible work from the saved task. Workers receive the scope and evidence they need. The coordinator keeps the task at any outstanding approval. Wizard reports configured workers, active-session availability, and worktree verification separately. Enabling the playbook saves a local preference under `.overdrive/multi-agent/`. Each delegation still requires an explicit user request. [Multi-agent workflow](skills/overdrive/references/multi-agent.md) · [Wizard setup](skills/overdrive-wizard/references/multi-agent-setup.md)

For model routing, Wizard previews the worker, current and proposed models, and the exact native configuration change. It applies the change after approval and reports the configured model separately from the model observed in a worker run. [Worker model settings](skills/overdrive-wizard/references/worker-models.md)

Local workers use scoped repository references. The cloud sender uses a workspace-approved route and an exact preview of the assignment and selected excerpts. [Worker context and CSV example](skills/overdrive/references/worker-context.md)

For a small context window, start with the opt-in compact checkpoint and expand evidence as needed. [Small-context workflow](skills/overdrive/references/small-context.md)

## Inspirations

The Hamon Overdrive name draws on Hirohiko Araki’s *JoJo’s Bizarre Adventure: Phantom Blood*. [Official episode guide](https://jojo-portal.com/en/anime/pb-bt/story/pb/)

Overdrive ships original playbooks and an offline architecture map for the techniques below. Installations run the workflow without third-party skill plugins. [Bundled playbooks](skills/overdrive/references/companions.md)

| Project | Role in Overdrive | Source |
| --- | --- | --- |
| Floorplan | Overdrive adapts its pan-and-zoom canvas, layered layout, and rounded connections for the review maps. | [Floorplan](https://github.com/haydenschmitty/floorplan) |
| Superpowers | Informed worktree isolation, test-first delivery, debugging, code review, and verification. | [Superpowers](https://github.com/obra/superpowers) |
| pstack | Lauren Tan's `poteto-mode` informed the investigation and diagnosis procedures and the Hillclimb approach to metric experiments. | [pstack](https://github.com/cursor/plugins/blob/main/pstack/README.md) |
| Autoresearch | Driveline's experiment skill informed the fixed verifier and trial limit used to improve an approved metric. | [Autoresearch](https://github.com/drivelineresearch/autoresearch-claude-code) |
| `grill-me` | Matt Pocock's interviewing skill informed decision interviews during research and grooming. | [Matt Pocock's skills](https://github.com/mattpocock/skills) |
| Ponytail | Informed the reuse-first implementation decision order and the review of duplicated rules and avoidable complexity. | [Ponytail](https://github.com/dietrichgebert/ponytail) |
| Anthropic's AI-native SDLC playbook | Informs how the task record carries intent, approval decisions, verification evidence, and handoff context between stages. | [The AI-native SDLC playbook](https://claude.com/resources/articles/the-ai-native-sdlc-playbook) |

The offline review page includes the adapted Floorplan code and an unmodified elkjs 0.9.3 layout bundle. Their license notices ship with the package and generated HTML. [Floorplan MIT license](skills/overdrive/assets/vendor/floorplan-LICENSE.txt) · [elkjs EPL-2.0](skills/overdrive/assets/vendor/elkjs-LICENSE.md) · [elkjs source](https://github.com/kieler/elkjs/tree/v0.9.3)

## Documentation

- [Usage examples](docs/usage-examples.md) cover delivery, cross-tab traceability, live Git changes, resuming and adopting work, and harness setup.
- [Hamon Overdrive skill](skills/overdrive/SKILL.md) routes commands to their workflow procedures.
- [Test design](skills/overdrive-plan/references/test-design.md) explains how to derive and approve test cases, scenarios, and pass counts.
- [Workflow evidence](skills/overdrive/references/workflow-evidence.md) covers approvals, test and architecture proofs, Quality decisions, and Git handoff.
- [Guardrail setup](skills/overdrive-wizard/references/guardrail-setup.md) documents registration and native verification. [Worktree policy](skills/overdrive/references/guardrail-hook.md#opt-in-for-one-worktree) documents required enforcement.
- [Routing evaluation](CONTRIBUTING.md#repeat-the-fresh-session-evaluation) shows how to measure an actual agent session and check its writes, checkpoint, and next owner.
- [Bundled playbooks](skills/overdrive/references/companions.md) maps each technique to its stage and procedure.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the repository layout, test commands, and pull request guidance.

## License

[GNU General Public License v3.0](LICENSE)
