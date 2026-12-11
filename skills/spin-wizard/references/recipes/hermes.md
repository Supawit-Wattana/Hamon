# Hermes Agent guardrail recipe

**Use when** Hermes Agent is the selected executor for guardrail setup, verification, or removal.

**Inputs.** Confirm the worktree and executing profile or launch options.

## Procedure

**Register.** Run the [shared setup](../guardrail-setup.md#register-in-your-harness) with `--agent hermes` in the execution profile. Wizard links the bundled plugin and runs `hermes plugins enable --no-allow-tool-override overdrive-guardrail` in the selected `HERMES_HOME`. The adapter covers local `write_file` and `patch`. [Plugin preset](../../../overdrive/hooks/overdrive-guardrail/plugin.yaml) · [Hermes plugins](https://hermes-agent.nousresearch.com/docs/user-guide/features/plugins)

**Remove.** Disable `overdrive-guardrail` in that profile. Remove its `plugins/overdrive-guardrail` symlink if it points to the bundle being removed. [Removal prerequisites](../guardrail-setup.md#remove-a-registration)

## Verify

Restart the relevant session or service, then check plugin enablement, the resolved worktree, and its project instructions. For a delegated task, verify those observations in the profile that edits. [Verification](../guardrail-setup.md#verify-the-setup) · [Hermes delegation](https://hermes-agent.nousresearch.com/docs/user-guide/features/delegation)

## Stop

Report the observed result and next action through [Wizard](../../SKILL.md#verify-and-report).

## Specialist onboarding

Follow [shared harness onboarding](../../../spin/references/harness-onboarding.md) for role mappings, skill loading and lifecycle differences. Use this recipe for native guardrail setup on the actual executor. Mapping configuration alone does not prove live availability, observed model or worker enforcement.
