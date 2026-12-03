# Doctor and walkthrough

## Doctor

From the target project on its execution host, run the helper bundled with the loaded skill.

~~~sh
node "<installed-overdrive>/scripts/wizard-doctor.mjs" --agent <harness>
~~~

Omit `--agent` when the harness is unresolved. Pass an exact `--task` ID for a focused check. Use `--profile`, `--config-dir`, or Claude Code's `--settings` path when they affect the session. Pass `--trust` only from native observation of the intended handler in the target session. The default is `unknown`. For an oh-my-hermes worker, select the worker’s actual executor and profile. If the helper cannot start, report the missing runtime or package from the available evidence.

Report these results in order:

1. **Installation and tools.** Confirm which package the harness loads, then report missing package files, install receipt issues, and Git, Node.js, or Python 3 problems. When a trusted Hamon source checkout is available, check drift from that checkout with `python3 install.py --local --check --dest <loaded-skills-directory>`. A receipt’s presence establishes installation metadata. The installer check verifies contents against the selected source. [Installer check](https://github.com/Supawit-Wattana/hamon#check-the-installed-copy)
2. **Workspace and guardrails.** Report the worktree, storage, review page and freshness, policy mode, active task, and adapter configuration. Check how the target session loads the hook and `AGENTS.md`. Use `/hooks` for pending Codex trust. Use [native guardrail verification](../../../references/guardrail-hook.md#verify-the-setup) to distinguish observed enforcement from configuration.
3. **Task and delegation.** Report the selected task or queue, any evidence to reconcile, saved owner and next action, and latest context dispatch when present. The helper reports candidate configuration sources and playbook status. For worker roles, live availability, and configured versus observed models, use [native discovery](multi-agent-setup.md#inspect-delegation).

Give one next action with its owner. For a paused task, include its saved unblock condition and call out independent setup issues. When several tasks qualify, show how to select one. Skill loading, trust, and enforcement that cannot be observed stay unverified. Doctor reads the workspace and reports changes the user can authorize separately.

## Walkthrough

Show the user what to send as an **agent chat message**. In a harness without skill mentions, use `Use Overdrive <command>`. A walkthrough reads the current state and presents examples. Command execution and gate decisions happen in separate user requests.

- **Adapt the starting point.** Use the compact Doctor report for the current or selected task. A full tour starts with the user's next applicable step, then gives the rest of the delivery sequence in brief. For a named stage, cover that stage and the condition for continuing. Accept stage and command names such as `setup`, `groom`, `grind`, `plan`, `implementation`, `review`, `quality`, `handoff`, and `resume`.
- **Make each step usable.** Show the message to send, what Overdrive produces, where to inspect it, and who acts next. Put copyable messages in `text` blocks. Use the exact task, revision, and candidate when they are known. Label worked examples and keep placeholders for values the agent will return.
- **Guide one step at a time when asked.** Show the next message and what the user should look for in the response. Wait for their result before coaching the following step. At a paused gate, start with its saved blocker and decision owner. End with one next action.

### Choose where to start

| Situation | Message to send and what to expect |
|---|---|
| First use | Send `$overdrive wizard doctor`, then `$overdrive init` if storage is missing. Expect readiness, a summary of existing documents, and the shared Review page. Use `$overdrive wizard setup --agent <name>` when the harness needs configuration. [Workspace setup](../../overdrive-workspace-setup/SKILL.md#initialize) |
| New change | Send `$overdrive groom <request>` with the desired behavior, constraints, and intended Git endpoint. Use `$overdrive grind --save` to refine the working cards. Review the exact roadmap when it is ready for Plan. [Grind](../../../references/grind.md#refine-a-paper-only-roadmap) |
| Existing task | Send `$overdrive status <task>` and check the stage, evidence, blocker, and owner. Use `$overdrive resume <task>` once the saved prerequisites are satisfied. Use `$overdrive migrate <task>` to adopt existing work or reconcile its evidence. [Resume and status](../../../references/commands.md#inspect-or-resume-a-task) |
| Review only | Send `$overdrive review <task>` for a candidate audit, or `$overdrive review` for roadmap progress. Follow the supplied Review tab and revision. [Review](../../overdrive-review/SKILL.md) |
| Plan without execution | Send `$overdrive groom <request>. Keep it paper-only for review.` The roadmap and plan pause delivery until the applicable version is promoted and approved. [Paper-only roadmap](../../../references/grooming.md#paper-only-roadmaps) · [Paper-only plan](../../../references/delivery.md#paper-only-plans) |

### Worked example with a CSV date range

Send one message at a time. Use the task ID and versions returned by Overdrive in place of the placeholders.

1. **Groom the change.** Send `$overdrive groom Add an optional inclusive UTC date range to CSV export. Preserve the region filter and CSV columns. Preserve existing behavior when dates are omitted. Require my Quality decision before a local commit.` Expect a coarse working roadmap and any focused questions needed for refinement. [Roadmap Review](../../../references/grooming.md#roadmap-review)
2. **Grind the roadmap.** Send `$overdrive grind --save`. If date precision affects a card's readiness, resolve it in Groom and run Grind again. When the exact delivery revision is ready, review its card mappings, criteria, estimates, dependencies, and gate rules, then accept that revision before choosing a task. [Grind and promotion](../../../references/grind.md#refine-a-paper-only-roadmap)
3. **Approve the plan.** Send `$overdrive plan <task-id>`. In **Plan**, check the exact scope, Design where applicable, test scenarios and expected results, and Git endpoint. If you accept the example’s endpoint, send `I approve plan <plan-id> for <task-id> and authorize the local commit described in it.` [Approve](../../../references/delivery.md#plan-and-approve-gate)
4. **Implement and test.** Send `$overdrive run <task-id>` after Approve. Expect the pre-edit **Blueprint**, the expected RED failure, the GREEN result, and the candidate for review. Existing tests can be corrected when an approved requirement establishes the conflict. [Test-first implementation](../../../references/delivery.md#test-first-implementation)
5. **Review and hand off.** Send `$overdrive review <task-id>` to inspect findings and checks for the exact candidate. If the checks pass and the plan requires your Quality decision, send `I approve Quality for <task-id> at <candidate-digest>. Proceed with the local commit authorized in plan <plan-id>.` If handoff is still pending and the checkpoint is eligible, send `$overdrive resume <task-id>`. Check the Git reference, verified handoff receipt, and next action. [Quality and Git handoff](../../../references/delivery.md#quality-gate-and-git-handoff)

If a requirement changes, describe the correction at Roadmap Review. If the candidate misses an accepted criterion, request changes against that candidate and review the refreshed evidence. [Revision rules](../../../references/task-state.md#draft-and-approved-versions)
