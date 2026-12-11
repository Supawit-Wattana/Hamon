# Pi guardrail recipe

**Use when** Pi is the selected executor for guardrail setup, verification, or removal.

**Inputs.** Confirm the worktree and executing profile or launch options.

## Procedure

**Register.** Run the [shared setup](../guardrail-setup.md#register-in-your-harness) with `--agent pi`. Wizard returns the intended `pi --extension …/pi-guardrail.js` arguments. Add those arguments to the active launch. The adapter covers `edit` and `write`. [Pi extension events](https://docs.pi.dev/latest/extensions#tool_call)

**Remove.** Remove the `--extension` argument that loads `pi-guardrail.js` from that launch or configuration. [Removal prerequisites](../guardrail-setup.md#remove-a-registration)

## Verify

Check the loaded extension in the actual session. For project instructions, check whether `AGENTS.override.md` takes precedence. [Verification](../guardrail-setup.md#verify-the-setup) · [Pi configuration](https://docs.pi.dev/latest/configuration)

## Stop

Report the observed result and next action through [Wizard](../../SKILL.md#verify-and-report).

## Specialist onboarding

Follow [shared harness onboarding](../../../spin/references/harness-onboarding.md) for role mappings, skill loading and lifecycle differences. Use this recipe for native guardrail setup on the actual executor. Mapping configuration alone does not prove live availability, observed model or worker enforcement.
