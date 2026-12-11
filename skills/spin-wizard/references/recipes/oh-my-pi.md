# oh-my-pi guardrail recipe

**Use when** oh-my-pi is the selected executor for guardrail setup, verification, or removal.

**Inputs.** Confirm the worktree and executing profile or launch options.

## Procedure

**Register.** Run the [shared setup](../guardrail-setup.md#register-in-your-harness) with `--agent oh-my-pi`. Wizard returns `omp --extension …/omp-guardrail.js` arguments. Keep the intended profile and other launch flags. The adapter covers `edit`, `write`, and `apply_patch` with identifiable local paths. Use direct local paths for covered edits in a guarded worktree. [oh-my-pi extensions](https://github.com/can1357/oh-my-pi/blob/main/docs/extensions.md)

**Remove.** Remove the `--extension` argument that loads `omp-guardrail.js` from that launch or configuration. [Removal prerequisites](../guardrail-setup.md#remove-a-registration)

## Verify

Check that the extension loaded in the intended session. The main session loads root `AGENTS.md` as project context. Check task-subagent context in the actual worker. [Verification](../guardrail-setup.md#verify-the-setup) · [oh-my-pi context files](https://github.com/can1357/oh-my-pi/blob/main/docs/context-files.md)

## Stop

Report the observed result and next action through [Wizard](../../SKILL.md#verify-and-report).

## Specialist onboarding

Follow [shared harness onboarding](../../../spin/references/harness-onboarding.md) for role mappings, skill loading and lifecycle differences. Use this recipe for native guardrail setup on the actual executor. Mapping configuration alone does not prove live availability, observed model or worker enforcement.
