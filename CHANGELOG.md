# Hamon Overdrive changelog

## Unreleased

- After reporting readiness, `$overdrive init` reads existing workdir documents and summarizes project context with source links.
- Context-only exploration and document-reading requests stop at a read-only summary, including when invoked through `$overdrive groom`.
- Live delivery and covered edit hooks require an eligible roadmap task and follow the current checkpoint's workflow receipt. Saved handoffs still verify against their recorded receipt.
- Task-scoped Design approval rules bind the approved Design revision and the designated reviewer's decision to the plan.
- Grooming splits tasks estimated at more than one hour of active work into verifiable subtasks using bounded research and Grillme.
- Test planning starts with the happy path and designs the minimum repository suite, scenario, and case coverage needed for the approved scope.
- Roadmap and plan drafts keep their version IDs through feedback. Changes to an approved version get a new ID and go through review before taking effect.
- Roadmap acceptance is recorded before planning, and tasks bound to an amendment require a matching approved plan before covered edits. Earlier review rounds stay in history, and status lists eligible ready tasks without checkpoints.
- Quality and handoff verify recorded candidate findings. Scheduled numeric targets compare proved observations to the accepted threshold.
- Resume guidance names the next action at every checkpoint, and queue status starts with the compact checkpoint summary.
- The shared Plan tab formats draft and approved plans as navigable documents, preserves exact Markdown in **Source**, and compares saved versions alongside scope, checks, gates, and approval evidence.
- The Design tab adds a System Design track for reviewing component boundaries, data flows and contracts, failure and recovery behavior, and open tradeoffs.
- The Changes tab shows staged, unstaged, and untracked Git paths, including renamed files and merge conflicts, from the worktree at review generation.
- Architecture’s Code map shows the selected candidate’s changed files and links mapped paths to their cards.
- Review history groups revisions by roadmap stream, task ID, or stack. On wide screens it sits beside the map, with a clearer selection marker and readable dates. Selecting a revision opens its map or plan document.

## v0.1.2-beta

- Added a square Hamon repository icon and a 1280 × 640 GitHub social preview. Both use the gold lightning mark and plum palette. [Repository icon](docs/assets/hamon-repository-icon.png) · [Social preview](docs/assets/hamon-social-preview.png)

This pre-release also includes the [workflow and review updates documented for v0.1.1-beta](#v011-beta).

## v0.1.1-beta

- Bundled the implementation map and workflow playbooks. The current package runs without separate companion skill installations.
- Added workdir research before grooming, a focused decision interview, newest-first roadmap history, and quantitative Quality rules with explicit enforcement points.
- Added schema 3 workflow receipts. New plans bind approved RED assertions and named test targets. Implementation exit checks the frozen pre-edit map, and Quality checks the exact candidate review and the required human decision. Current requests for changes block handoff. Earlier approved receipts remain readable and verifiable.
- Expanded the shared review with revision comparison, map flows, Design decisions, and saved Terraform readiness and candidate evidence. Governing roadmap selection follows the task's approval or recorded revision order.
- Shortened command routing and added concise checkpoint output with pending recurrence alerts for fresh sessions.
- Added installer `--check` for package drift, native Codex `apply_patch` coverage, and native Hermes worker-profile coverage for oh-my-hermes.

## v0.1.0-beta

The first beta packages Overdrive’s AI-native delivery workflow, review workspace, and harness adapters.

- Groom a roadmap with human-reviewed gate rules, approve a task plan, deliver with test-first guardrails, and verify the Git handoff. Resume from saved checkpoints and evidence.
- Review current and historical Roadmap, Design, Architecture, and Infrastructure as Code evidence in one offline viewer.
- Install, upgrade, and uninstall Overdrive for Codex, Claude Code, Pi, oh-my-pi, Hermes Agent, and oh-my-hermes. The installer supports project and account scopes and keeps a rollback copy when upgrading a managed installation.
- Run `$overdrive migrate` after upgrading an existing workspace to prepare its storage and rebuild its review page. Run `$overdrive migrate <task>` to adopt or reconcile one existing task.

In this tag, implementation requires the separate Floorplan skill. Use `$overdrive wizard` to check the active harness and register the optional edit guardrail. Codex hook trust requires confirmation in the harness. oh-my-hermes uses the adapter for the worker’s actual executor. [Requirements and harness support](README.md#harness-compatibility)

Install with `--ref v0.1.0-beta`, or extract that tag's source archive and run `install.py --local`. [v0.1.0-beta source](https://github.com/Supawit-Wattana/hamon/tree/v0.1.0-beta)
