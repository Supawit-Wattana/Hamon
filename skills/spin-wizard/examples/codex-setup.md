# Set up the project-local Codex guardrail

The intended Git worktree already has Hamon installed and a project `AGENTS.md`. You want guardrail setup for Codex and prefer to leave worker routing at its current settings.

```text
$overdrive wizard doctor codex
```

Doctor reports the loaded package, worktree, current hook registration and trust, and any storage or checkpoint issues. If the expected handler is absent, request setup.

```text
$overdrive wizard setup --agent codex
```

Wizard inspects and previews the project registration, then applies the scoped changes. It merges the Hamon handler into `.codex/hooks.json` and appends its managed block once to the existing `AGENTS.md`. Playbook installation and model changes are separate choices. Decline them to keep the current worker routing.

If Codex reports pending trust, open `/hooks` in the intended session and review and trust the exact handler. Run Doctor again after the session reloads. If the report only establishes registration, describe native enforcement as unverified until it has been observed in that session. [Codex recipe](../references/recipes/codex.md) · [Native verification](../references/guardrail-setup.md#verify-the-setup)
