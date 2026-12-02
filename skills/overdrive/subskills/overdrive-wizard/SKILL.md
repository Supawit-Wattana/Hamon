---
name: overdrive-wizard
description: Use to check or set up Overdrive hooks, native delegation, and worker models in Codex, Claude Code, Pi, oh-my-pi, Hermes Agent, or oh-my-hermes.
---

# Overdrive Wizard

Start with the process that will execute the edits. Skill loading, adapter registration, native enforcement, and the worktree policy each need their own evidence.

| Command | Scope |
| --- | --- |
| `$overdrive wizard [agent]` | Inspect project instructions, guardrails, native delegation, and worker models. Default to the current harness when identifiable. This command is read-only. |
| `$overdrive wizard setup --agent <name>` | Inspect first, then set up project instructions and the selected adapter within scope. Offer separate choices for the bundled playbook and worker model changes. |

Accept `wizard setup <agent>` as an alias. Select `codex`, `claude-code`, `pi`, `oh-my-pi` (or `omp`), `hermes` (Hermes Agent), or `oh-my-hermes`. Accept the corresponding display names. If the executor is unclear, report what can be inspected and ask the user to identify the target before changing configuration.

## Inspect the executing environment

1. Resolve the active Git worktree from the executor's working directory. Identify the harness, its launch options, and the effective profile if applicable. For oh-my-hermes, check the worker's executor and profile. Follow the row for the actual executor if a worker is delegated to another harness. For a container or remote backend, verify on that execution host.
2. Resolve the package that the executor actually loads, then check Git, Node.js, Python 3, and its adapter files. When a Hamon source checkout is available, compare it with the loaded copy using `python3 install.py --local --check --dest <loaded-skills-directory>` from that checkout. Report drift and use the approved source and destination when upgrading. [Installation check](https://github.com/Supawit-Wattana/hamon#check-the-installed-copy)
3. Check the actual registration against the selected row in the [guardrail reference](../../references/guardrail-hook.md#register-in-your-harness). Observe trust or enablement in the executing harness when possible. For Codex, inspect `/hooks` in the target session and report pending trust as a user action. For Hermes, verify plugin enablement in the worker's effective profile. Treat a file on disk as registration evidence only.
4. Read the active worktree policy, covered paths, bundled map builder availability, and task state with the [status check](../../references/workflow-evidence.md#roadmap-review-and-approve). When hook trust cannot be observed, run this from the worktree root.

   ~~~sh
   node "<installed-overdrive>/scripts/workflow.mjs" status unknown
   ~~~

   The helper reports the supplied observations. Verify discovery, registration, and trust in the native harness.

5. Follow [multi-agent discovery](references/multi-agent-setup.md#inspect-delegation) for the selected executor. Report configuration, active-session availability, and worktree verification separately. Include the configured and observed worker models when evidence is available.
6. Check the root `AGENTS.md` using [project instruction inspection](../../references/guardrail-hook.md#project-instructions). Verify whether the effective session loads the block if you can observe its instructions.

## Set up the selected harness

For a model-only request, inspect the target and go directly to [Configure worker models](references/worker-models.md#configure-worker-models).

1. Inspect first. If the package is missing and installation is in scope, pass `--agent <agent>` and the intended scope to the installer. Select the execution profile for Hermes and oh-my-hermes. Preserve local or differing installations and report conflicts. [Project-local install instructions](https://github.com/Supawit-Wattana/hamon#install-in-one-project)
2. Follow the selected adapter's [registration instructions](../../references/guardrail-hook.md#register-in-your-harness). Reuse an existing matching registration. Merge only the authorized hook entry into existing Codex or Claude Code settings, preserving unrelated entries. For a session launched with a Claude Code preset or Pi-family extension, use the documented runtime option. For Hermes, preserve existing profile files and plugin links and enable the plugin in the execution profile. Leave a conflicting entry in place until its owner resolves it. Route any interactive trust, restart, or reload step to the person who can perform it.
3. Apply the [append-only project instructions](../../references/guardrail-hook.md#project-instructions) in the selected worktree. Create `AGENTS.md` if absent. Skip this edit when the user requests account-only setup.
4. Repeat inspection after registration or reload. Keep active guardrail state, the standing worktree policy, gate evidence, source files, tests, and Git refs unchanged during harness setup.
5. Offer the [multi-agent playbook opt-in](references/multi-agent-setup.md#enable-the-playbook) for the detected harness, profile, and worktree. Obtain a separate yes before writing the binding. Continue the ordinary setup and report the choice if the user declines.
6. Offer [Configure worker models](references/worker-models.md#configure-worker-models) when there is a supported route or the user requests a model change. Preview the exact native change and get separate approval before applying it.

## Verify and report

For read-only inspection, use any existing native results that match the adapter and execution setup. During setup, when an isolated native session is available, test the exact adapter with the harness's covered tool in a disposable Git repository with a required, idle guardrail policy. Verify that a covered edit is denied without changing its target and that an uncovered edit succeeds. Report the native result separately from what was observed about registration and trust in the target session. If native evidence is unavailable, report enforcement as unverified and give the exact verification step.

For oh-my-hermes, identify the actual worker and profile from a completed agent-board task before reporting live routing as verified. A native Hermes worker-profile check establishes discovery and enforcement for that profile and worktree. [Agent board reference](https://github.com/rlaope/oh-my-hermes/blob/main/docs/AGENT-BOARD.md)

Report the harness and profile, worktree, skill availability, project instruction status and observed loading, adapter registration and trust, policy mode, covered edit tools, and observed verification result. Include the multi-agent binding, discovered workers or candidates, configured versus observed models, live availability, and verification evidence or missing check. Give the next action and its owner. Stop after the report.
