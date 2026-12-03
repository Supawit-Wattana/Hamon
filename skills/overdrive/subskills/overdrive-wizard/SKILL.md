---
name: overdrive-wizard
description: Use to diagnose an Overdrive installation and worktree, walk through the workflow, or set up guardrails and worker routing for a supported harness.
---

# Overdrive Wizard

| Command | Scope |
| --- | --- |
| `$overdrive wizard doctor [agent] [--task <id>]` | Diagnose the installed skill, harness, worktree, and checkpoint. Read-only. |
| `$overdrive wizard walkthrough [stage] [--task <id>]` | Coach the user through what to send, what to inspect, and when to decide. Read-only. |
| `$overdrive wizard setup --agent <name>` | Inspect, then configure the selected harness and project within scope. |

`wizard [agent]` aliases `wizard doctor [agent]`. Resolve the named modes before interpreting a positional argument as a harness. Accept `wizard setup <agent>`, display names, and `codex`, `claude-code`, `pi`, `oh-my-pi` (or `omp`), `hermes`, and `oh-my-hermes`. Default to the current harness when identifiable. Resolve worktree, launch options, profile, and actual executor on the host that will edit. If the target is unclear, report what you can inspect and ask the user to identify it before writes.

## Inspect the executing environment

Use [Doctor](references/doctor-walkthrough.md#doctor) for a diagnosis. Use [Walkthrough](references/doctor-walkthrough.md#walkthrough) to demonstrate how to use Overdrive, with a copyable prompt and the expected result. Both routes are read-only.

## Set up the selected harness

For a model-only request, inspect the target and go directly to [Configure worker models](references/worker-models.md#configure-worker-models).

1. Inspect first. Install a missing package only within scope, using `--agent` and the intended install scope and profile. Use the approved source and destination for upgrades. Preserve custom installs and report drift or conflicts. [Installer](https://github.com/Supawit-Wattana/hamon#install-in-one-project)
2. Preview and apply [adapter setup](../../references/guardrail-hook.md#register-in-your-harness). Reuse effective registrations, report conflicts, and route interactive trust or reload to its owner. Apply [append-only AGENTS.md setup](../../references/guardrail-hook.md#project-instructions) for project setup. Account-only setup skips that edit.
3. Offer [playbook opt-in](references/multi-agent-setup.md#enable-the-playbook) separately from [worker model changes](references/worker-models.md#configure-worker-models), which apply when supported or requested. Each needs its own approval. Continue ordinary setup if the user declines. Setup preserves the worktree policy, active state, gate evidence, source files, tests, and Git refs.

## Verify and report

Repeat inspection after changes or reload. Use [native verification and the report checklist](../../references/guardrail-hook.md#verify-the-setup). Give the next action and its owner, then stop.
