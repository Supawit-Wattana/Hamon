# Overdrive guardrail hooks

The hooks use one policy and one worktree state file across the supported harnesses. They check structured file changes in an opted-in local Git worktree.

1. Test and production edits require a recorded human approval matching the current roadmap and plan.
2. Editing, deleting, renaming, or replacing a test present at the start of the task requires an exact-path correction record citing the approved requirement and the conflict.
3. Production edits require failing-test evidence for the current plan and matching hashes for the tests that established the failure. Apply and run tests before submitting a separate production edit.
4. In required mode, schema 3 and later require the verified Blueprint before covered edits and the approved assertion failure before production edits.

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

Check loading in the target session after its normal reload or restart. Codex and Pi can prefer a higher-priority file such as `AGENTS.override.md`. oh-my-pi loads root `AGENTS.md` as project context in its main session, and task subagents can have different context. Check the resolved worktree and project context for Hermes and the actual oh-my-hermes worker. [Codex project guidance](https://learn.chatgpt.com/docs/agent-configuration/agents-md) · [Pi configuration](https://docs.pi.dev/latest/configuration) · [oh-my-pi context files](https://github.com/can1357/oh-my-pi/blob/main/docs/context-files.md) · [Hermes delegation](https://hermes-agent.nousresearch.com/docs/user-guide/features/delegation)

For Claude Code, use `/memory` to check the effective instructions. It can load `AGENTS.md` directly depending on the session's settings. If another project instruction file takes precedence, the owner can enable both formats or add the `@AGENTS.md` import to the root `CLAUDE.md`. Wizard only edits `AGENTS.md`. [Claude Code project instructions](https://code.claude.com/docs/en/memory#load-agents-md)

`AGENTS.md` supplies agent instructions. The registered, trusted [adapter](#register-in-your-harness) and [required worktree policy](#opt-in-for-one-worktree) enforce covered tool edits.

## Register in your harness

Use the helper from the package loaded by the executing harness. Run it from the target Git worktree on the execution host. Hooks need Python 3 and Git. Required mode also uses Node.js to verify evidence.

~~~sh
helper="<installed-overdrive>/scripts/wizard-hooks.mjs"
node "$helper" inspect --agent "<harness>"
node "$helper" preview --agent "<harness>"
node "$helper" apply --agent "<harness>" --confirmed "<preview>"
~~~

Use the same scope options on all three calls. Pass `--profile` or `--config-dir` if the live selection differs from discovery. For a selected Claude Code preset, pass `--settings <path>`. Preview is read-only. Apply accepts its current token, reuses matching JSON registrations, and preserves unrelated entries. A changed target or conflict calls for fresh inspection. Check other native registration sources before adding a handler to avoid duplicate execution.

| Harness | Setup output and native check | Covered tools |
|---|---|---|
| Codex | Merges [PreToolUse](../hooks/hooks.json) into the trusted project's `.codex/hooks.json`. Review the exact handler and trust it in `/hooks`. [Codex hooks](https://learn.chatgpt.com/docs/hooks) | `apply_patch` |
| Claude Code | Merges [PreToolUse](../hooks/claude-settings.json) into `.claude/settings.json` or the selected preset. Launch with the returned `--settings` arguments when a standalone preset was selected. [Claude Code hooks](https://code.claude.com/docs/en/hooks) | `Edit`, `Write`, `NotebookEdit` |
| Pi | Returns `pi --extension …/pi-guardrail.js` launch arguments. Add the extension to the intended launch and verify it loaded. [Pi extension events](https://docs.pi.dev/latest/extensions#tool_call) | `edit`, `write` |
| oh-my-pi | Returns `omp --extension …/omp-guardrail.js` launch arguments. Keep the intended profile and any other launch flags. Verify the loaded extension. [oh-my-pi extensions](https://github.com/can1357/oh-my-pi/blob/main/docs/extensions.md) | `edit`, `write`, `apply_patch` with identifiable local paths |
| Hermes Agent | Links the [bundled plugin](../hooks/overdrive-guardrail/plugin.yaml) and runs `hermes plugins enable --no-allow-tool-override overdrive-guardrail` in the selected `HERMES_HOME`. Restart the relevant session or service, then verify enablement. [Hermes plugins](https://hermes-agent.nousresearch.com/docs/user-guide/features/plugins) | Local `write_file` and `patch` |
| oh-my-hermes | Uses the same Hermes setup for the worker's actual execution profile. Workers delegated to another harness use that executor's adapter. [Agent Board](https://github.com/rlaope/oh-my-hermes/blob/main/docs/AGENT-BOARD.md) | Local Hermes `write_file` and `patch` |

Keep each extension or plugin with the installed package so it can find `guardrail.py`. Hermes enablement is per execution profile. The worktree policy is per checkout. For nonlocal sessions, inspect on the host that edits. In an opted-in oh-my-pi worktree, use direct local paths for guarded edits because opaque targets are denied.

## Verify the setup

Track **configuration**, **live loading or trust**, and **observed enforcement** separately. Configuration and an enable command's result are disk or command evidence. Check the effective session for loading and trust.

During read-only inspection, reuse matching native evidence. During setup, when an isolated native session is available, use a disposable Git worktree with a required, idle policy. Verify that the adapter denies a covered edit without modifying its target and allows an uncovered edit. Report the fixture result separately from the target session's loading and trust. With no matching native evidence, report enforcement as unverified and identify the missing check. For oh-my-hermes, use a completed Agent Board task to verify live worker routing, including the actual executor, profile, and worktree.

Report worktree, harness and profile, skill availability or drift, project instruction status and loading, adapter status and trust, policy mode, covered tools, and verification result. Include playbook binding, discovered workers, live availability, and configured versus observed models. Name the next action and its owner.

## Remove a registration

Before uninstalling Overdrive, remove the adapter registration that points to that copy. If a task is active, save its checkpoint and follow the guardrail release procedure for the worktree before changing harness settings. [Guardrail lifecycle](workflow-evidence.md#required-guardrail-mode)

| Harness | Remove the Hamon registration |
|---|---|
| Codex | Remove the Hamon `PreToolUse` handler from the project's `.codex/hooks.json`. Keep any other handlers under the same matcher. |
| Claude Code | Remove the launch option that loads Hamon's `claude-settings.json`, or remove the Hamon handlers from `.claude/settings.json` if you merged the preset there. |
| Pi and oh-my-pi | Remove the `--extension` option for `pi-guardrail.js` or `omp-guardrail.js` from the launch command or configuration that loads it. |
| Hermes Agent and oh-my-hermes | Disable `overdrive-guardrail` in the profile that runs the work. Remove its `plugins/overdrive-guardrail` symlink if it points to the package being removed. |

Remove any separate skill-discovery link to this copy and reload the affected harness session or service.

## Opt in for one worktree

For new enforced worktrees, register and trust the adapter, then save `.overdrive/guardrail-policy.json` with the worktree's test and production patterns.

```json
{
  "required": true,
  "test_patterns": ["tests/*", "*.test.ts"],
  "production_patterns": ["src/*"]
}
```

After plan approval, use the [activation and release commands](workflow-evidence.md#required-guardrail-mode). A required idle worktree blocks covered edits. Keep the generated active `.overdrive/guardrail.json` out of Git.

### Older opt-in state

An existing worktree can opt in with a manually maintained `.overdrive/guardrail.json`. Leave `approval` absent until the human has approved the plan. A worktree with neither a required policy nor active state passes through. The following is the legacy format.

```json
{
  "baseline": "FULL_STARTING_COMMIT_ID",
  "roadmap": "roadmap-r4",
  "plan": "pricing-p2",
  "approval": {
    "roadmap": "roadmap-r4",
    "plan": "pricing-p2",
    "record": "task/pricing.md#approved-plan"
  },
  "test_patterns": ["tests/*", "*.test.ts"],
  "production_patterns": ["src/*"],
  "preexisting_tests": [],
  "test_corrections": {}
}
```

- Use the full ID of the starting commit in `baseline`. `test_patterns` and `production_patterns` are repo-relative shell-style patterns and match case-insensitively. `*` can match across directories. The test classification takes precedence when both match. Paths outside both classes remain available for ordinary edits. Add tests already present before the task but absent from the starting commit to `preexisting_tests`. New tests created during the task can be refined before the failing run.
- For an authorized correction, add an entry under `test_corrections` keyed by the existing repo-relative test path. Its `plan` must match the active plan. Its `requirement` must cite the approved requirement, and its `conflict` must explain the specific assertion or setup problem. A failing test that matches the approved requirement sends the fix to production code.
- After observing the expected failure, add `red` with the active `plan`, the test `command`, an `evidence` reference to the saved result, and `test_sha256`, a map from the relevant test paths to their SHA-256 digests. For example, get the digest with `shasum -a 256 tests/test_pricing.py`. In required mode attach the approved revision digests and the structured result proof. Update evidence after rerunning changed tests. Refresh the active references and human approval when the roadmap or plan changes. [Test-first evidence](workflow-evidence.md#required-guardrail-mode)
- When the task hands off, closes, or pauses for a different task in the same worktree, archive the checkpoint in its task record and remove the active state file. On resume, restore state after checking the approved references and evidence against the working tree. For required worktrees, use activate and release for these state transitions and keep the standing policy in place.

The hooks check recorded approvals and evidence for the listed tools. Final candidate verification checks test-first and existing-test correction evidence for classified paths regardless of the editing tool. The task record and reviewer establish whether the cited failure or requirement conflict is valid. Apply the roadmap's Quality rules to all task changes and Git operations. [Candidate verification](workflow-evidence.md#candidate-and-quality) · [Codex tool coverage](https://learn.chatgpt.com/docs/hooks#tool-coverage)
