# Codex guardrail recipe

**Use when** Codex is the selected executor for guardrail setup, verification, or removal.

**Inputs.** Confirm the worktree and executing profile or launch options.

## Procedure

**Register.** Run the [shared setup](../guardrail-setup.md#register-in-your-harness) with `--agent codex`. Wizard merges the bundled `PreToolUse` handler into the trusted project's `.codex/hooks.json`. Review and trust that exact handler in `/hooks`. The adapter covers `apply_patch`. [Hook preset](../../../overdrive/hooks/hooks.json) · [Codex hooks](https://learn.chatgpt.com/docs/hooks)

**Remove.** Remove the Hamon `PreToolUse` handler from `.codex/hooks.json` and keep other handlers under the same matcher. [Removal prerequisites](../guardrail-setup.md#remove-a-registration)

## Verify

Reload and check the effective handler, trust, and native enforcement. For project instructions, check whether `AGENTS.override.md` takes precedence in the executing directory. [Verification](../guardrail-setup.md#verify-the-setup) · [Codex project instructions](https://learn.chatgpt.com/docs/agent-configuration/agents-md)

## Stop

Report the observed result and next action through [Wizard](../../SKILL.md#verify-and-report).

## Specialist onboarding

Follow [shared harness onboarding](../../../spin/references/harness-onboarding.md) for role mappings, skill loading and lifecycle differences. Use this recipe for native guardrail setup on the actual executor. Mapping configuration alone does not prove live availability, observed model or worker enforcement.
