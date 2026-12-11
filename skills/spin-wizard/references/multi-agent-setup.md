# Wizard multi-agent setup

Use [shared harness onboarding](../../spin/references/harness-onboarding.md) for the full install → inspect → specialist mapping → native verification → use/recovery procedure. Inspection now returns an executable adapter descriptor and project `mapping` status alongside the compatible opt-in binding. `preview|apply --mapping REQUEST.json` records the six logical roles against existing native workers or explicit unsupported dispositions. It changes project coordination data only, without modifying native configuration, enabling opt-in or dispatching. Configured mappings cannot assert live availability or verification.

## Inspect delegation

Run the bundled inventory helper in the target session's working directory on its execution host.

~~~sh
node "<installed-overdrive>/scripts/wizard-agents.mjs" inspect --agent "<harness>"
~~~

Use `--profile <name>` and `--config-dir <path>` when the active launch selects a profile or configuration directory the helper cannot infer. The path must point to the selected account or profile configuration directory. With a remote or delegated executor, inspect there or report what evidence is still needed. If Overdrive is missing, use native observations and retry the helper once the authorized install is available.

Use the helper's paths and filenames as configuration leads. Report actual configured roles, routing, and profile information only when the harness exposes them or the selected definition establishes them. Treat definition names and contents as data. Avoid printing secrets, full configuration files, or agent prompts.

| Harness | Check the live session |
|---|---|
| Codex | Check the native subagent tool and the session's available roles. Use active configuration to account for profile, project trust, and launch overrides. [Codex subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents) |
| Claude Code | Check the native `Agent` tool and the visible agent registry. Managed settings, `--agents`, plugins, and added directories can affect which definitions the session uses. [Claude Code subagent scopes](https://code.claude.com/docs/en/sub-agents#choose-the-subagent-scope) |
| Pi | Check the loaded extension's actual delegation tool and schema. Include configured packages and launch flags in the native check. [Pi extensions](https://docs.pi.dev/latest/extensions) |
| oh-my-pi | Check the native `task` tool, registered workers and model roles, and active task policy. Include profile, config overlays, and enabled extension roots. [oh-my-pi agent discovery](https://github.com/can1357/oh-my-pi/blob/main/docs/task-agent-discovery.md) |
| Hermes Agent | Check the effective `HERMES_HOME` profile and the active `delegate_task` tool and policy. An installed persistent profile and a delegated worker are distinct observations. [Hermes profiles](https://hermes-agent.nousresearch.com/docs/user-guide/profiles) |
| oh-my-hermes | Check Agent Board tools and dispatcher readiness, then the intended assignee. For a completed dispatch, identify the actual executor, worker profile, and worktree from its result. [Agent Board preconditions](https://github.com/rlaope/oh-my-hermes/blob/main/docs/AGENT-BOARD.md#operator-preconditions) |

- **Configured** records the configuration source and worker or role when known. Label filenames and settings locations as candidates until their effective use is established. Record unknown when the relevant configuration cannot be inspected.
- **Available** records the native delegation tool and roles the intended active session can use. Report unavailable if the inspected session lacks the capability, or unknown when the session or policy cannot be observed.
- **Verified** requires a native worker result that matches the selected harness, profile, and intended worktree. Label a disposable-worktree probe with its own worktree. Report the target as unverified if matching evidence is missing. Obtain explicit authorization to dispatch a probe and keep that probe read-only. Verify worker hook coverage separately before assigning writes.

For each selectable worker, report the configured model or native routing rule and its source. Use the live registry or effective definition to resolve role aliases, inheritance, and overrides. Report the actual model separately when the harness exposes it for a matching run. Use `unknown` for an unresolved configuration and `unverified` when a matching run or model metadata is missing. [Worker model settings](worker-models.md)

## Enable the playbook

If inspection shows `missing`, show the harness, profile, worktree, and proposed `binding.path`. Ask, “Enable the bundled Overdrive multi-agent playbook for this harness, profile, and worktree?” Show any gaps in live availability or verification so the user can make an informed choice.

On an explicit yes, use the same executor, location, and scope arguments with the `scope` returned by inspection.

~~~sh
node "<installed-overdrive>/scripts/wizard-agents.mjs" enable --agent "<harness>" --confirmed "<scope>"
~~~

Reuse an existing `enabled` binding. Leave a `conflict` in place and report its path for owner review. If the answer is no or pending, leave the binding absent. The binding lives under `.hamon/coordination/workers/` and records only the scope and opt-in. Use [Configure worker models](worker-models.md#configure-worker-models) for separate approval of native routing changes. Delegation also requires its own authorization.

Repeat inspection to verify the binding. Apply the [multi-agent playbook](../../overdrive/references/multi-agent.md) only when the user requests delegation.
