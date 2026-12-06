---
name: overdrive-wizard
description: Use to diagnose an Overdrive installation and worktree, walk through the workflow, or set up guardrails and worker routing for a supported harness.
---

# Overdrive Wizard

Use [command routing](../overdrive/references/commands.md#resolve-the-request) to select Doctor, Walkthrough, or Setup. Accept display names and the harness names in [Harness recipes](#harness-recipes), including `omp` for oh-my-pi. Default to the current harness when identifiable. Resolve worktree, launch options, profile, and actual executor on the host that will edit. If the target is unclear, report what you can inspect and ask the user to identify it before writes.

## Inspect the executing environment

Use [Doctor](references/doctor-walkthrough.md#doctor) for a diagnosis. Use [Walkthrough](references/doctor-walkthrough.md#walkthrough) to demonstrate how to use Overdrive, with a copyable prompt and the expected result. Both routes are read-only.

## Set up the selected harness

For a model-only request, inspect the target and go directly to [Configure worker models](references/worker-models.md#configure-worker-models).

1. Inspect first. Install a missing package only within scope, using `--agent` and the intended install scope and profile. Use the approved source and destination for upgrades. Preserve custom installs and report drift or conflicts. [Installer](https://github.com/Supawit-Wattana/hamon#install-in-one-project)
2. Open the recipe for the selected executor and profile. Use the shared [inspect, preview, and apply procedure](references/guardrail-setup.md#register-in-your-harness) from that worktree. Reuse effective registrations, report conflicts, and route interactive trust or reload to its owner. Apply [append-only AGENTS.md setup](references/guardrail-setup.md#project-instructions) for project setup. Account-only setup skips that edit.
3. Offer [playbook opt-in](references/multi-agent-setup.md#enable-the-playbook) separately from [worker model changes](references/worker-models.md#configure-worker-models), which apply when supported or requested. Each needs its own approval. Continue ordinary setup if the user declines. Setup preserves the worktree policy, active state, gate evidence, source files, tests, and Git refs.

## Harness recipes

Open one recipe for registration, native verification, or removal. If a worker edits through another executor, use that executor’s recipe and active profile.

- [Codex](references/recipes/codex.md)
- [Claude Code](references/recipes/claude-code.md)
- [Pi](references/recipes/pi.md)
- [oh-my-pi](references/recipes/oh-my-pi.md)
- [Hermes Agent](references/recipes/hermes.md)
- [oh-my-hermes](references/recipes/oh-my-hermes.md)

## Verify and report

Repeat inspection after changes or reload. Use [native verification and the report checklist](references/guardrail-setup.md#verify-the-setup), then [report the outcome](../overdrive/references/task-state.md#report-the-outcome) and stop.

For a worked example, see the [Codex guardrail setup example](examples/codex-setup.md).
