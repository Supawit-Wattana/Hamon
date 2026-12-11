# Set up Overdrive guardrail hooks

## Project enforcement choice

Use the [shared guardrail contract](../../spin/references/guardrails.md#project-settings-and-enforcement). Register or change adapters only within the setup request's authority. Registration and required edit interception are separate choices: initialization/installation do not opt in, and ordinary setup preserves existing worktree policy and active state. An explicit owner request or standing project instruction can select required enforcement; reuse it without asking for the same decision again. Preserve an existing required policy until an authorized change.

Without required enforcement, report missing optional interception without making it a new delivery prerequisite. With required enforcement, verify the actual editor/worker session before covered edits. Report configuration, live loading/trust and observed enforcement independently; a successful registration does not prove the other two.

## Project instructions

Wizard project setup installs a short workflow block in the active Git worktree's root `AGENTS.md`. It creates the file if absent and appends once to an existing regular UTF-8 file without changing its existing bytes. It reuses a matching block and reports edited or damaged blocks and linked paths as conflicts for the workspace owner.

Run the read-only check from the target worktree, using the package loaded by the harness.

~~~sh
node "<installed-overdrive>/scripts/wizard-instructions.mjs" inspect
~~~

During project setup, read the applicable instructions. If their rules conflict with the proposed block, report the conflict to the workspace owner. Otherwise apply and repeat inspection.

~~~sh
node "<installed-overdrive>/scripts/wizard-instructions.mjs" apply
~~~

Check instruction loading in the target session after its normal reload or restart. Use the selected harness recipe for its native check.

`AGENTS.md` supplies agent instructions. The registered, trusted [adapter](#register-in-your-harness) and [required worktree policy](../../overdrive/references/guardrail-hook.md#opt-in-for-one-worktree) enforce covered tool edits.

## Register in your harness

Use the helper from the package loaded by the executing harness. Run it from the target Git worktree on the execution host. Hooks need Python 3 and Git. Required mode also uses Node.js to verify evidence.

~~~sh
helper="<installed-overdrive>/scripts/wizard-hooks.mjs"
node "$helper" inspect --agent "<harness>"
node "$helper" preview --agent "<harness>"
node "$helper" apply --agent "<harness>" --confirmed "<preview>"
~~~

Use the same scope options on all three calls. Pass `--profile` or `--config-dir` if the live selection differs from discovery, plus any options required by the selected recipe. Preview is read-only. Apply accepts its current token, reuses matching JSON registrations, and preserves unrelated entries. A changed target or conflict calls for fresh inspection. Check other native registration sources before adding a handler to avoid duplicate execution.

Use the [recipe for the selected harness](../SKILL.md#harness-recipes) to check the effective registration, trust, and reload steps. Keep extensions and plugins with the installed bundle so they can find the shared guardrail script. The worktree policy is per checkout. For remote work, inspect on the host that will edit.

## Verify the setup

Track **configuration**, **live loading or trust**, and **observed enforcement** separately. Configuration and an enable command's result are disk or command evidence. Check the effective session for loading and trust.

During read-only inspection, reuse matching native evidence. During setup, when an isolated native session is available, use a disposable Git worktree with a required, idle policy. Verify that the adapter denies a covered edit without modifying its target and allows an uncovered edit. Report the fixture result separately from the target session's loading and trust. With no matching native evidence, report enforcement as unverified and identify the missing check.

Report worktree, harness and profile, skill availability or drift, project instruction status and loading, adapter status and trust, policy mode, covered tools, and verification result. Include playbook binding, discovered workers, live availability, and configured versus observed models. Name the next action and its owner.

## Remove a registration

Before uninstalling Overdrive, remove the adapter registration that points to that copy. If a task is active, save its checkpoint and follow the guardrail release procedure for the worktree before changing harness settings. [Guardrail lifecycle](../../overdrive-implement/references/implementation-evidence.md#required-guardrail-mode)

Follow the removal steps in the [selected harness recipe](../SKILL.md#harness-recipes).

Remove any separate skill-discovery link to this copy and reload the affected harness session or service.
