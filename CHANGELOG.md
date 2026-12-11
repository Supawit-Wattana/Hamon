# Hamon changelog

Changes under Unreleased describe the current source checkout. Published release notes below retain the behavior of those versions. For using Hamon, start with the [user guide](docs/user-guide.md).

## Unreleased

### Workflow

- Link every skill to one shared guardrail contract for authority, scope, evidence, scoped holds and truthful completion. Keep native edit-hook enforcement an explicit project choice while preserving standing required policies and domain checks.

- Separate responsibilities across Hamon (idea to requirements), Overdrive (requirements to software) and Spin (questions, feedback and shared services). Install the 15 supporting skills as one bundle.
- Carry accepted features, requirements, stack and deployment direction into a milestone roadmap. Use one approved plan per milestone, with smaller tasks and TDD. Allow bounded refinements within the approved commitment.
- Deliver the first candidate locally for manual testing. Record actual feedback; automated checks and demo data do not establish user acceptance.
- Prioritize open decisions. Medium/low decisions remain nonblocking; critical/high decisions hold affected work only when needed now and no authorized alternative exists. Audit refresh problems do not create delivery gates.

### Hamon Review

- Provide Overview, Decisions, Requirements, Delivery and Exchanges in a self-contained Svelte HTML viewer. Prepare maps in Node; installed workflows need no frontend build tooling.
- Keep current work compact, make Needs review keyboard-scrollable, paginate requirements and exchanges independently, and group exchange details for desktop and phone screens.
- Separate milestone direction in Roadmap from execution tasks in Plan. Preserve document, comparison, history, design, architecture, infrastructure, traceability and live Git views.
- Record explicit local decisions through the owning domain validators. Preserve exact revision links, changed-target checks, retry recovery and scoped feedback. Keep offline exports read-only.

### Engineering and compatibility

- Initialize domain-based `.hamon/` layout 4 and explicitly migrate legacy `.overdrive/` workspaces with byte-preserved evidence, path aliases, recoverable publication and retained backups. Keep Node and native guardrail adapters on the same storage mapping.

- Retain exact local candidates, task attempts, current results, findings and handoffs. Preserve completed work, prerequisite contracts and later canonical decisions during recovery.
- Allow supported additions to existing tests without weakening original assertions. Protect each attempt's RED bytes and mode, require verifiable proposals, and account for every final test change.
- Check milestone task/check/decision data and Tasks template expressions. Keep legacy payload compatibility and browser verification outside those typed boundaries.
- Keep shared setup, Doctor and migration in Spin, with compatible Hamon/Overdrive aliases and managed-install rollback. Preserve saved legacy task records and their explicit procedures.
- Retain project-level edit adapters, opt-in delegation, scoped worker context, compact checkpoints, reusable lessons and source-only Terraform review.
- Add paired behavioral evaluation with fixed scenarios, trace checks, independent scoring and separate synthetic results. No measured model improvement is claimed.

### Documentation

- Provide a customer user guide and quick start, with this repository's local setup in a separate workspace page. Move detailed installation, background and older reporting examples into labeled references.
- Align setup, evidence, delivery, review and recovery guidance with the shared guardrails. Separate bundle updates, explicit storage migration, adapter registration and required interception; keep audit repairs nonblocking and historical records intact.
- Keep source and reusable tests in `hamon`; execute all development tests and demos in `hamon-workbench`.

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

In this tag, implementation requires the separate Floorplan skill. Use `$overdrive wizard` to check the active harness and register the optional edit guardrail. Codex hook trust requires confirmation in the harness. oh-my-hermes uses the adapter for the worker’s actual executor. [Requirements and harness support](docs/installation.md#harness-compatibility)

Install with `--ref v0.1.0-beta`, or extract that tag's source archive and run `install.py --local`. [v0.1.0-beta source](https://github.com/Supawit-Wattana/hamon/tree/v0.1.0-beta)
