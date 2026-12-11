# Claude Code guardrail recipe

**Use when** Claude Code is the selected executor for guardrail setup, verification, or removal.

**Inputs.** Confirm the worktree and executing profile or launch options.

## Procedure

**Register.** Run the [shared setup](../guardrail-setup.md#register-in-your-harness) with `--agent claude-code`. Use `--settings <path>` on inspect, preview, and apply for a selected standalone preset. Wizard merges `PreToolUse` into `.claude/settings.json` or that preset. Launch with the returned settings arguments when a standalone preset was selected. Covered tools are `Edit`, `Write`, and `NotebookEdit`. [Hook preset](../../../overdrive/hooks/claude-settings.json) · [Claude Code hooks](https://code.claude.com/docs/en/hooks)

**Remove.** Remove the launch option for Hamon's `claude-settings.json` or the Hamon handlers from `.claude/settings.json` if the preset was merged there. [Removal prerequisites](../guardrail-setup.md#remove-a-registration)

## Verify

Use `/memory` to check effective project instructions. If settings or another instruction file take precedence, the owner can enable loading `AGENTS.md` or import it with `@AGENTS.md` in the root `CLAUDE.md`. Wizard writes the root `AGENTS.md` when doing project setup. [Verification](../guardrail-setup.md#verify-the-setup) · [Claude Code project instructions](https://code.claude.com/docs/en/memory#load-agents-md)

## Stop

Report the observed result and next action through [Wizard](../../SKILL.md#verify-and-report).

## Specialist onboarding

Follow [shared harness onboarding](../../../spin/references/harness-onboarding.md) for role mappings, skill loading and lifecycle differences. Use this recipe for native guardrail setup on the actual executor. Mapping configuration alone does not prove live availability, observed model or worker enforcement.
