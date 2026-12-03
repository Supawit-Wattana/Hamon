# ![Hamon Overdrive](docs/assets/hamon-overdrive.png)

Hamon Overdrive guides coding agents from a human-reviewed roadmap through plan approval, test-first implementation, and verified Git handoff.

**Pinned beta v0.1.2-beta** · [Release notes](CHANGELOG.md#v012-beta) · [Pinned installation](#install-the-beta)

This README describes the current source checkout. See [Unreleased](CHANGELOG.md#unreleased) for changes after the pinned beta.

- Groom a roadmap with an inline Mermaid diagram and quantitative gate rules. Approve the task scope, test cases and scenarios, and Git endpoint before editing.
- Build a pre-edit implementation map, verify RED, and protect existing tests. Check the exact candidate and its review before Git handoff.
- Review roadmaps, plans, System Design, architecture, and infrastructure in one offline workspace. Follow code back to its bound design, roadmap criteria, and approved paths. Open the local preview to follow live Git changes.
- Resume from a compact checkpoint with evidence links and pending recurrence alerts. Enable project-level guardrails for supported editing tools.

## Requirements

| Use | Requirements |
| --- | --- |
| Install from GitHub | Python 3, Git, and curl |
| Install from a local Hamon checkout | Python 3 |
| Deliver an Overdrive task | Git and Node.js. The test suite uses Node.js 24 or later. |
| Build and open review pages | Node.js for generation and a browser for the offline viewer |
| Enforce covered edits in required mode | Git, Node.js, Python 3, and a registered and trusted adapter |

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

Use `$overdrive wizard` to check the active installation, guardrails, and multi-agent support. Run `$overdrive wizard setup --agent pi` to configure the Pi adapter and decide whether to enable the bundled multi-agent playbook for the selected harness, profile, and worktree. Registration, trust, and live verification depend on the executing session. [Overdrive Wizard](skills/overdrive/subskills/overdrive-wizard/SKILL.md) · [Adapter setup](skills/overdrive/references/guardrail-hook.md) · [Verification matrix](CONTRIBUTING.md#harness-compatibility-checks)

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

After updating the skill, open a project session with the updated Overdrive package and send `$overdrive migrate`. Run it once in each worktree with an existing `.overdrive/` workspace. The command updates the storage layout and Git ignore rules, then rebuilds the shared review page with the installed assets. Saved tasks, approvals, and frozen evidence stay at their existing paths. [Workspace migration](skills/overdrive/subskills/overdrive-migrate/SKILL.md#upgrade-the-workspace)

Workspace Setup compares the layout recorded in `.overdrive/workspace.json` with the layout supported by the loaded skill. A newer layout requires a compatible installation before setup can write. Existing workspaces without a marker are recognized as legacy and get a marker after successful setup or migration. A standalone context pass reports the version without writing it. [Workspace version check](skills/overdrive/subskills/overdrive-workspace-setup/SKILL.md#check-the-workspace-version)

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

Open an agent session at the root of your Git project after installing Overdrive. The package includes the workflow playbooks and map builder. [Installation](#install)

1. Send `$overdrive init` to prepare the `.overdrive/` workspace, report readiness, and gather context from existing project documents.
2. Send `$overdrive groom Add CSV export to the report`. Overdrive prepares a coarse paper-only roadmap and Mermaid diagram for refinement.
3. Send `$overdrive grind --save` to refine every card. Resolve any readiness decisions in Groom and continue Grind. Review and accept the exact delivery roadmap when it is ready for Plan. [Grind](skills/overdrive/references/grind.md#refine-a-paper-only-roadmap)
4. Send `$overdrive plan REPORT-CSV`, using the task ID from the promoted roadmap. Review any required Design revision. Then approve the exact plan, named tests, checks, and Git endpoint.
5. Send `$overdrive run REPORT-CSV` after approval. Overdrive builds the implementation map before edits, verifies RED before changing production code, and checks the exact candidate and Architecture review before handoff. When Quality requires a human decision, review that candidate and record your decision.
6. Send `$overdrive review` to see what finished, what is blocked, and who owns the next action. [Hamon Overdrive Review](skills/overdrive/subskills/overdrive-review/SKILL.md)

The plan defaults to a local commit. A push, pull request, or merge needs authorization for that endpoint. [Delivery workflow](skills/overdrive/references/delivery.md#plan-and-approve-gate)

## Usage

Open `.overdrive/review/index.html` for **Hamon Overdrive Review**. History groups saved revisions by roadmap stream, task, or infrastructure stack. The theme follows the system by default and also supports Light and Dark. [Review workspace](skills/overdrive/references/workspace-review.md)

| Tab | What to review |
| --- | --- |
| **Overview** | The current checkpoint, work awaiting review, open decisions and issues, and the worktree change count. |
| **Roadmap** | Acceptance criteria, task dependencies, scope, and declared Approve and Quality rules for the selected round. |
| **Plan** | The exact draft and its approval evidence. Use **Document**, **Contents**, and **Source** to read it, or **Compare** to inspect another version. |
| **Design** | A System Design map with data contracts, named flows, requirements traceability, and planned suites with cases, scenarios, and test type badges. |
| **Architecture** | The pre-edit **Blueprint**, saved candidates, and changed-file trees. Select a code card and open **Traceability** to follow its exact Design and roadmap links and inspect the approved paths. |
| **Infrastructure** | Saved or locally imported Terraform state, plan, and parsed IaC. Inspect proposed actions, readiness, and linked checks. |
| **Traceability** | Follow requirements and scope through the selected roadmap, plan, and Design to saved code and Terraform evidence. |
| **Changes** | Staged, unstaged, untracked, and conflicted paths in a folder tree. Expand a file in the [local preview](skills/overdrive/references/workspace-review.md#follow-git-changes-live) to see its diff. |

Use **Compare** on a map to highlight added, edited, and deleted items and connections. Select a deleted card to inspect its baseline evidence. [CSV reviewer walkthrough](docs/usage-examples.md#trace-a-csv-date-range-change)

Overdrive keeps task records and durable evidence in `.overdrive/tasks/` and `.overdrive/evidence/`. Temporary work goes in `.overdrive/scratch/`. The generated viewer, scratch files, and active guardrail state are local to the worktree. A fresh session reads the active command and checkpoint first, then opens the evidence it needs. [Storage and handoff](skills/overdrive/references/task-state.md)

Agents publish Roadmap and Plan revisions and update checkpoints through the JSON CLI. At Quality → Handoff, Overdrive exports `.overdrive/review/handoff/<TASK-ID>.md` for local use. [Review write commands](skills/overdrive/references/workspace-review.md#update-review-records)

Send `$overdrive <command>` as a message to your agent. In a harness without skill mentions, say `Use Overdrive <command>` and point the agent to the installed `SKILL.md` if needed. Angle brackets mark required arguments. Square brackets mark optional arguments.

For a context-only start, send `overdrive start with current workspace's context files`. Overdrive checks the workspace layout version, reads the existing project documents, and stops at a read-only summary. [Workspace Setup](skills/overdrive/subskills/overdrive-workspace-setup/SKILL.md#gather-project-context)

`$overdrive` is the entrypoint. It loads the bundled Groom, Grind, Plan, or Implement subskill when that action is eligible. `resume` reads the checkpoint first, so it can load Groom to resolve a decision while the saved stage stays at Grind. Harnesses can load the linked `SKILL.md` directly when native invocation is unavailable. [Command and checkpoint routing](skills/overdrive/references/commands.md#load-the-owning-subskill)

| Command | What it does |
| --- | --- |
| `$overdrive help` | Lists commands and usage. |
| `$overdrive init` | Prepares project storage, reports readiness, then reads and summarizes existing project documents. |
| `$overdrive wizard doctor [agent] [--task <id>]` | Diagnoses the loaded skill, tools, instructions, guardrails, delegation, and task readiness. `$overdrive wizard [agent]` is an alias. |
| `$overdrive wizard walkthrough [stage] [--task <id>]` | Guides you through what to send, what to inspect, and when to decide. Ask for one step at a time when learning the workflow. |
| `$overdrive wizard setup --agent <name>` | Sets up the selected adapter and appends or creates the project’s `AGENTS.md` block. Offers playbook opt-in and worker model changes separately. The positional form remains an alias. |
| `$overdrive groom <request>` | Researches the request and freezes a coarse paper-only roadmap for Grind. Context-only work ends with a summary. |
| `$overdrive grind [task or topic] [--save]` | Refines every paper-only roadmap card or researches a standalone gap. Add `--save` to save a refinement draft or research findings for review. |
| `$overdrive wrap-up [task] [--save]` | Previews reusable lessons with evidence. Add `--save` to record them in `.overdrive/learnings.md`. |
| `$overdrive plan <task>` | Presents a versioned task plan and stops at the Approve gate. |
| `$overdrive run <task>` | Runs one approved task through test-first implementation, Quality, and the agreed Git handoff. |
| `$overdrive resume [task]` | Rechecks approvals and evidence, then continues from a saved checkpoint. |
| `$overdrive multi-agent <request>` | Uses native delegation for the selected Overdrive command, with one coordinator and the usual approval boundaries. |
| `$overdrive migrate` | Brings an existing `.overdrive/` up to the installed version and refreshes its review page. |
| `$overdrive migrate <task>` | Adopts existing work and identifies its earliest unresolved checkpoint. |
| `$overdrive status [task]` | Reports one task's checkpoint, or summarizes the current roadmap and queue when no task is given. |
| `$overdrive review refresh` | Rebuilds the shared review UI from saved evidence and reports warnings. [Agent CLI](skills/overdrive/references/workspace-review.md#refresh-the-review-page) |
| `$overdrive review [task]` | Audits the named candidate or walks through overall roadmap progress when no task is given. |

`status`, `review`, `grind` and `wrap-up` without `--save`, and Wizard doctor and walkthrough are read-only. `$overdrive progression review` is an alias for `$overdrive review`. Use an exact task ID for Wizard’s `--task` option. Other task commands also accept an unambiguous task name. [Full command reference](skills/overdrive/references/commands.md)

For example, `$overdrive multi-agent resume REPORT-CSV` delegates the next eligible work from the saved task. Workers receive the scope and evidence they need. The coordinator keeps the task at any outstanding approval. Wizard reports configured workers, active-session availability, and worktree verification separately. Enabling the playbook saves a local preference under `.overdrive/multi-agent/`. Each delegation still requires an explicit user request. [Multi-agent workflow](skills/overdrive/references/multi-agent.md) · [Wizard setup](skills/overdrive/subskills/overdrive-wizard/references/multi-agent-setup.md)

For model routing, Wizard previews the worker, current and proposed models, and the exact native configuration change. It applies the change after approval and reports the configured model separately from the model observed in a worker run. [Worker model settings](skills/overdrive/subskills/overdrive-wizard/references/worker-models.md)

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
- [Test design](skills/overdrive/references/test-design.md) explains how to derive and approve test cases, scenarios, and pass counts.
- [Workflow evidence](skills/overdrive/references/workflow-evidence.md) covers approvals, test and architecture proofs, Quality decisions, and Git handoff.
- [Guardrail setup](skills/overdrive/references/guardrail-hook.md) documents the shared inspect, preview, and apply helper, covered tools, and live verification for each harness.
- [Bundled playbooks](skills/overdrive/references/companions.md) maps each technique to its stage and procedure.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the repository layout, test commands, and pull request guidance.

## License

[GNU General Public License v3.0](LICENSE)
