# Hamon Overdrive changelog

## v0.1.0-beta

The first beta packages Overdrive’s AI-native delivery workflow, review workspace, and harness adapters.

- Groom a roadmap with human-reviewed gate rules, approve a task plan, deliver with test-first guardrails, and verify the Git handoff. Resume from saved checkpoints and evidence.
- Review current and historical Roadmap, Design, Architecture, and Infrastructure as Code evidence in one offline viewer.
- Install, upgrade, and uninstall Overdrive for Codex, Claude Code, Pi, oh-my-pi, Hermes Agent, and oh-my-hermes. The installer supports project and account scopes and keeps a rollback copy when upgrading a managed installation.
- Run `$overdrive migrate` after upgrading an existing workspace to prepare its storage and rebuild its review page. Run `$overdrive migrate <task>` to adopt or reconcile one existing task.

Floorplan is required during implementation. Use `$overdrive wizard` to check the active harness and register the optional edit guardrail. Codex hook trust requires confirmation in the harness. oh-my-hermes uses the adapter for the worker’s actual executor. [Requirements and harness support](README.md#harness-compatibility)

Install from the versioned Git tag or extract the source archive and use `install.py --local`. [Beta installation](README.md#install-the-beta)
