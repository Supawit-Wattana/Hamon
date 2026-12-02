---
name: overdrive-wizard
description: Use to check or set up Overdrive hooks, native delegation, and worker models in Codex, Claude Code, Pi, oh-my-pi, Hermes Agent, or oh-my-hermes.
---

# Overdrive Wizard

| Command | Scope |
| --- | --- |
| `$overdrive wizard [agent]` | Read-only readiness check. Default to the current harness when identifiable. |
| `$overdrive wizard setup --agent <name>` | Inspect, then configure the selected harness and project within scope. |

Accept `wizard setup <agent>`, display names, and `codex`, `claude-code`, `pi`, `oh-my-pi` (or `omp`), `hermes`, or `oh-my-hermes`. Resolve the executor, launch options, profile, and Git worktree on the host that will edit. For an oh-my-hermes worker using another executor, use that executor's adapter. If the target is unclear, report what you can inspect and ask the user to identify it before writes.

## Inspect the executing environment

1. Find the loaded Overdrive package and check Git, Node.js, and Python 3. If a Hamon checkout is available, check drift with `python3 install.py --local --check --dest <loaded-skills-directory>` from that checkout. [Installation check](https://github.com/Supawit-Wattana/hamon#check-the-installed-copy)
2. Run the [registration helper](../../references/guardrail-hook.md#register-in-your-harness) and check loading or trust in the target session. Run `node "<installed-overdrive>/scripts/workflow.mjs" status <observed-trust>` from the worktree root for policy, covered paths, task state, and the map builder. Use `unknown` when trust cannot be observed.
3. Check [project instructions](../../references/guardrail-hook.md#project-instructions) and [worker discovery](references/multi-agent-setup.md#inspect-delegation), including what actually loads and the configured versus observed models.

## Set up the selected harness

For a model-only request, inspect the target and go directly to [Configure worker models](references/worker-models.md#configure-worker-models).

1. Inspect first. Install a missing package only within scope, using `--agent` and the intended install scope and profile. Use the approved source and destination for upgrades. Preserve custom installs and report drift or conflicts. [Installer](https://github.com/Supawit-Wattana/hamon#install-in-one-project)
2. Preview and apply [adapter setup](../../references/guardrail-hook.md#register-in-your-harness). Reuse effective registrations, report conflicts, and route interactive trust or reload to its owner. Apply [append-only AGENTS.md setup](../../references/guardrail-hook.md#project-instructions) for project setup. Account-only setup skips that edit.
3. Offer [playbook opt-in](references/multi-agent-setup.md#enable-the-playbook) separately from [worker model changes](references/worker-models.md#configure-worker-models), which apply when supported or requested. Each needs its own approval. Continue ordinary setup if the user declines. Setup preserves the worktree policy, active state, gate evidence, source files, tests, and Git refs.

## Verify and report

Repeat inspection after changes or reload. Use [native verification and the report checklist](../../references/guardrail-hook.md#verify-the-setup). Give the next action and its owner, then stop.
