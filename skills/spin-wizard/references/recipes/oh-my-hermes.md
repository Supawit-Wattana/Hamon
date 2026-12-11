# oh-my-hermes guardrail recipe

**Use when** oh-my-hermes is the selected executor for guardrail setup, verification, or removal.

**Inputs.** Confirm the worktree and executing profile or launch options.

## Procedure

**Register.** Use `--agent oh-my-hermes` with the [shared setup](../guardrail-setup.md#register-in-your-harness) for the actual Hermes worker profile and worktree. This uses the [Hermes plugin registration](hermes.md) and covers local `write_file` and `patch`. If Agent Board dispatches to another executor, open that executor’s recipe instead. [Agent Board](https://github.com/rlaope/oh-my-hermes/blob/main/docs/AGENT-BOARD.md)

**Remove.** Disable `overdrive-guardrail` in the executing profile and unlink its plugin symlink if it points to the bundle being removed. [Removal prerequisites](../guardrail-setup.md#remove-a-registration)

## Verify

Check enablement and instruction loading in the actual worker after its reload. Use a completed Agent Board task to verify live routing, including its executor, profile, and worktree. [Verification](../guardrail-setup.md#verify-the-setup)

## Stop

Report the observed result and next action through [Wizard](../../SKILL.md#verify-and-report).

## Specialist onboarding

Follow [shared harness onboarding](../../../spin/references/harness-onboarding.md) for role mappings, skill loading and lifecycle differences. Use this recipe for native guardrail setup on the actual executor. Mapping configuration alone does not prove live availability, observed model or worker enforcement.
