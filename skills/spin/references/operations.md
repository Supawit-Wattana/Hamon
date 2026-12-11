# Shared workspace operations

Spin owns one implementation of workspace operations, used equally through `$hamon`, `$overdrive` and `$spin`. Existing Overdrive command forms remain aliases. Resolve these forms before a domain's default workflow. Match longest forms first, preserve context-only/view-only requests, and show help for unknown commands.

Follow the [shared guardrails](guardrails.md). Setup and migration preserve existing authority, evidence and project policy. Initialization does not enable required edit hooks; selecting that enforcement mode is an explicit project decision, separate from reporting or configuring an adapter.

| Form after any main skill | Owner and stopping point |
|---|---|
| `init` | [Workspace setup](../../spin-workspace-setup/SKILL.md#initialize): prepare the selected project, gather context, report readiness. |
| `wizard doctor [agent] [--task <id>]`, `wizard [agent]` | [Wizard](../../spin-wizard/SKILL.md#inspect-the-executing-environment): read-only diagnosis. |
| `wizard walkthrough [stage] [--task <id>]` | [Wizard walkthrough](../../spin-wizard/references/doctor-walkthrough.md#walkthrough): coach without executing the example commands. Offline Quality practice may generate its isolated lesson only as documented. |
| `wizard setup --agent <name>`, `wizard setup <agent>` | [Wizard setup](../../spin-wizard/SKILL.md#set-up-the-selected-harness): inspect target/scope, preserve native registration and trust checks and separate playbook/model choices. Stop after setup report. |
| `migrate` | [Migrate layout](../../spin-migrate/SKILL.md#upgrade-the-workspace): compatible storage/layout conversion, preserve historical evidence. |
| `migrate <task>` | [Adopt task](../../spin-migrate/SKILL.md#adopt-existing-work): reconcile existing evidence through its domain owner; never infer acceptance or engineering readiness. |

Use `node <main-skill>/scripts/operations.mjs <form>` from the selected project for shared helper dispatch. `inspect` and `prepare` are storage helper modes. Init/inspect/prepare/bare migrate invoke the canonical workspace helper. Doctor invokes the canonical Doctor helper. Setup, walkthrough and task adoption return a **procedure descriptor**, naming the owning skill and recipe to load; a descriptor is routing information, not an applied operation or authorization. Continue the named agent procedure within the original request. Unsupported commands and extra arguments fail without falling through to a write.

Canonical direct helpers are `spin-workspace-setup/scripts/workspace.mjs` and `spin-wizard/scripts/doctor.mjs`. Historical `overdrive/scripts/workspace.mjs` and `overdrive/scripts/wizard-doctor.mjs` delegate to them. Keep the full sibling bundle together: Spin uses Overdrive's shared evidence/guardrail libraries. Native delivery adapters remain engineering controls; moving service ownership does not grant their trust or configure them automatically.

Services use `.hamon/` domain storage (layout 4) for new projects and preserve compatible legacy-only `.overdrive/` workspaces until explicit Spin migration. The shared path resolver keeps historical references valid without rewriting evidence; both roots and an interrupted migration block normal writes. Spin owns mechanics and context transport. Hamon owns project intent, requirement acceptance and direction; Overdrive owns roadmap/plan validation, engineering evidence and delivery readiness. Migration routes semantic gaps to the relevant domain; missing approval remains missing. Preserve exact existing authorization and unaffected work. Audit records and generated views never become new gates.

The retired service directories are replaced rather than installed alongside their new owners. Service-owned resource paths move with them: `overdrive-wizard/scripts/quality-practice.mjs` is now `spin-wizard/scripts/quality-practice.mjs`. Update direct resource callers to the canonical Spin path; the Overdrive main command aliases and the two core helper wrappers above are preserved.

## Central review

`$spin review` opens/inspects [Spin Review](../../spin-review/SKILL.md); `review refresh` rebuilds its derived page; `review serve` starts the local interactive UI. The shared operations helper accepts these forms. Hamon/Overdrive semantic review commands keep their owning procedures and present through the same UI. Legacy `overdrive/scripts/workspace-review.mjs` and `review-page.mjs` are compatibility entrypoints/exports for the Spin-owned runtime.

## Specialist onboarding

`wizard setup` also routes [the shared specialist onboarding procedure](harness-onboarding.md). The existing installer ships coordination helpers and harness descriptors with the full sibling bundle. Wizard mapping preview/apply configures project role bindings only; native definition/model/permission changes use their existing preview and authority, and dispatch remains separate. Use [shared assignments](delegation.md) for authorized worker execution from Hamon, Overdrive or Spin.
