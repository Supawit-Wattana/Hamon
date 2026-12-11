---
name: spin
description: Use when Hamon and Overdrive exchange requirements, clarification or feedback, when an exchange resumes, or when shared workspace operations, specialist coordination or harness onboarding is needed.
---

# Spin

Apply the [shared guardrail contract](references/guardrails.md) across stages and skill switches. Read it once per working context and reuse it when already loaded.

For authorized delegation, use [shared specialist coordination](references/delegation.md) and its [durable execution contract](references/delegation-contracts.md), [role responsibilities and review lenses](references/specialists.md), and [harness onboarding](references/harness-onboarding.md). One coordinator retains the owning domain and canonical records. Native tools execute assignments; returned results need current verification and domain incorporation. Setup and skill switching do not dispatch workers.

Carry communication and operate shared workflow/workspace mechanics for Hamon and Overdrive in the selected workspace. Hamon owns requirements and direction; Overdrive owns implementation roadmaps and TDD delivery. Use [exchanges](references/exchanges.md) for the local record contract and commands.

- `ask <question>` identifies the originating workflow, exact requirement revision, intended recipient, affected work, expected response, and decision owner. Record a request before switching to the destination skill.
- `resume <exchange-id>` reads the saved exchange, loads its destination or requester as appropriate, and continues from the pending response or incorporation. Reuse existing evidence before asking the owner a question.
- `status [exchange-id]` reports unresolved exchanges, their actual status, affected work, and next owners without writes.

For initial handoff, verify Hamon's accepted requirements and direction, record Hamon → Overdrive, then load Overdrive for intake and implementation-roadmap preparation within the request. A technical impact question may reference a frozen unaccepted draft; it remains advisory.

Load [Hamon](../hamon/SKILL.md) for requirement intent and [Overdrive](../overdrive/SKILL.md) for delivery assessment. Return the answer and evidence to the requester. Record incorporation only when the requester has used it or verified that no change is needed. A response is not acceptance or approval.

For milestone delivery, use schema-2 exchanges with `affectedWork:[{milestoneId,taskIds?}]` and a proof-bound milestone/task origin. Keep the parent stage, route required holds only to affected children and dependents, and preserve independent dispositions. [Milestone communication and execution](../overdrive/references/milestone-workflow.md) retains schema-1 legacy exchanges.

Apply [open-decision triage](../overdrive/references/open-decisions.md) before recording a hold. Carry priority, rationale, immediate need, authorized alternative, and revisit condition in new requests. Medium/low requests remain advisory or deferred without a checkpoint hold.

Preserve the delivery stage and evidence while waiting. Record all blocking questions using the checkpoint writer and retain independent holds. A changed requirement goes through Hamon acceptance and the applicable Overdrive roadmap/plan amendment; an implementation defect against unchanged intent stays in Overdrive recovery.

These are local skill switches, not messages to other chats or background jobs. If evidence or an owner decision is missing, save the pending exchange and report the exact next action. [CSV clarification](examples/csv-clarification.md)
## Shared operations

- `init` and context/layout checks → [Workspace setup](../spin-workspace-setup/SKILL.md).
- `wizard [doctor|walkthrough|setup]` → [Wizard](../spin-wizard/SKILL.md).
- `migrate [task]` → [Migrate](../spin-migrate/SKILL.md).

[Shared command forms and helpers](references/operations.md) apply equally through Hamon, Overdrive and Spin. Use `.hamon/` domain storage for new workspaces and keep legacy-only `.overdrive/` storage usable until explicit Spin migration. Preserve immutable evidence through path aliases and retain legacy Overdrive command aliases. Shared operations own mechanics and route semantic decisions: Hamon owns project intent and acceptance, Overdrive owns engineering evidence and readiness. Setup, diagnosis and migration cannot fabricate either domain's approval or authorize delivery.

- `review [refresh|serve]` → [Central Review](../spin-review/SKILL.md), the shared surface for requirements, delivery, exchanges and owner decisions. Domain reviews retain their semantic authority.
