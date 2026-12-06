# Hamon Overdrive usage examples

Send these prompts to your coding agent from the project worktree. Send one message at a time and wait at each review step. Replace the example task IDs and versions with the ones the agent presents. For a list of commands, send `$overdrive help`. [Install Hamon Overdrive](../README.md#install) · [Command reference](../skills/overdrive/references/commands.md)

## Worked examples by skill

The CSV date-range examples follow one task from gathering context to reviewing a candidate. They also show how to adopt its existing evidence. Wizard has a separate example for project-local Codex setup.

| Skill | Example |
| --- | --- |
| Workspace Setup | [Read context with an active CSV task](../skills/overdrive-workspace-setup/examples/csv-date-range.md) |
| Groom | [Draft a paper-only CSV roadmap](../skills/overdrive-groom/examples/csv-date-range.md) |
| Grind | [Resolve a readiness decision and refine the card](../skills/overdrive-grind/examples/csv-date-range.md) |
| Plan | [Define the four CSV scenarios and stop at Approve](../skills/overdrive-plan/examples/csv-date-range.md) |
| Implement | [Record RED, GREEN, and candidate evidence](../skills/overdrive-implement/examples/csv-date-range.md) |
| Review | [Audit the saved CSV candidate](../skills/overdrive-review/examples/csv-date-range.md) |
| Migrate | [Upgrade the workspace and reconcile a CSV task](../skills/overdrive-migrate/examples/csv-date-range.md) |
| Wizard | [Set up the project-local Codex guardrail](../skills/overdrive-wizard/examples/codex-setup.md) |

## Open the review workspace

After `$overdrive init` reports readiness, the agent reads the workdir's existing project documents and summarizes the context with source links. Open `.overdrive/review/index.html` in your browser. **Hamon Overdrive Review** opens on Overview. Use Roadmap, Plan, Design, Architecture, and Infrastructure to inspect saved revisions or candidates. Use **Changes** to inspect the worktree.

To keep the review page dark while your device is in light mode, choose **Dark** in the header’s **Theme** selector. Choose **System default** to follow the device again. [Theme settings](../skills/overdrive-review/references/workspace-review.md#theme)

### Read the current workspace context

Send this as a standalone request when you want a working summary.

~~~text
overdrive start with current workspace's context files
~~~

Look for the layout status, a document count, and exact workdir-relative source links. For example, `README.md` can explain the project, `docs/reports.md` can document CSV behavior, and `.overdrive/tasks/<task-id>.json` can identify who owns a paused decision. The pass skips generated Review pages and scratch inputs. It stops at the summary even if a task is active. [Context-only worked example](../skills/overdrive-workspace-setup/examples/csv-date-range.md)

### Explore saved roadmap revisions

From an initialized project with a project-local Codex install, generate the bundled example in scratch. For another harness, set `skills_dir` to its active Overdrive skills directory.

~~~sh
skills_dir="$PWD/.agents/skills"
node "$skills_dir/overdrive-review/examples/roadmap-history.mjs" .overdrive/scratch
~~~

Open the printed review page. In **Roadmap**, select **R10**, then choose **Compare** with **R9**. Inspect the changed task cards on the same canvas and select a changed card for details. Select **Gates** to inspect the selected revision's Quality rules, or **Evidence → Revision field changes** to compare them. Use **Flows** to walk through the dependency sequence. The example creates a workspace inside scratch. [Roadmap walkthrough](../skills/overdrive-review/examples/roadmap-history.md)

## Deliver a new feature

This example adds CSV export with a local commit as the agreed Git endpoint. Start by preparing the worktree's `.overdrive/` storage.

~~~text
$overdrive init
~~~

Give the agent the desired behavior and constraints.

~~~text
$overdrive groom Add CSV export to the report. Export only filtered rows, include a header, emit only the header for an empty result, and quote fields that contain commas. Require all planned export scenarios to pass before candidate review. Require my Quality decision before a local commit.
~~~

Overdrive freezes a coarse paper-only snapshot for refinement. Respond to any focused questions that affect card readiness.

~~~text
$overdrive grind --save
~~~

Suppose Grind finds that date-boundary precision affects export readiness. It records the affected card and returns to Groom for your decision. After your answer, Grind prepares the next paper-only round. The saved checkpoint remains at `grind`. [Grind and promotion](../skills/overdrive-grind/references/recipes/refine-roadmap.md#refine-a-paper-only-roadmap)

```mermaid
flowchart LR
    G[Groom coarse paper-only roadmap] --> R[Grind all cards]
    R --> D{Readiness decision open?}
    D -->|Yes| G
    D -->|No| P[Review and accept exact delivery roadmap]
    P --> T[Plan selected task]
```

Review the exact delivery roadmap when Overdrive presents it for acceptance. Check the card mapping, criteria, estimates, dependencies, and gate rules. Use a task ID from the accepted delivery revision to request the plan.

~~~text
$overdrive plan REPORT-CSV
~~~

Open **Review plan** from Overview or use the agent's link to the Plan tab. Read the formatted **Document** and use **Contents** to jump to verification. Switch to **Source** if you need the exact Markdown. Inspect **Scope**, **Test cases**, and **Gates**. Confirm the plan and terms digests under **Evidence** before approving. A plan for this example can require four scenarios. [Plan Review](../skills/overdrive-review/references/plan-review.md#plan-review)

| Scenario | Expected result |
| --- | --- |
| `CSV-HEADER` | The first line contains the report's column names. |
| `CSV-FILTER` | Rows outside the active filter are excluded. |
| `CSV-EMPTY` | An empty report exports the header alone. |
| `CSV-COMMA` | The value `North, West` appears as one quoted field. |

Confirm the expected RED assertion for implementation and the verifier for the 4/4 target. If the plan and endpoint match your intent, send a decision like this. [Test design and counts](../skills/overdrive-plan/references/test-design.md)

~~~text
I approve plan P1 for REPORT-CSV and authorize the local commit described in that plan.
~~~

Ask the agent to execute the approved task.

~~~text
$overdrive run REPORT-CSV
~~~

The Architecture tab first shows a pre-edit map. The agent runs the approved tests on the baseline, records the expected assertion failure, and reuses suitable code or extends the code that owns the behavior. Existing tests need a documented requirement conflict before they can be changed. After the local gate verifies 4/4 scenarios against the candidate, inspect the separate Architecture review and the agent's findings. [Delivery workflow](../skills/overdrive/references/delivery.md)

Give the Quality decision for the exact candidate shown in the review. For example, replace `<candidate-digest>` with the displayed digest.

~~~text
I approve Quality for REPORT-CSV at candidate <candidate-digest>. Proceed with the local commit authorized in plan P1.
~~~

If you request changes, identify the criterion or finding to address. The agent holds the current stage and asks about any unresolved recovery decision. After the fix, it presents refreshed checks for the next candidate. A completed handoff includes the verified result, Git reference, and next action. [Stage transitions](../skills/overdrive/references/task-state.md#stage-transitions)

For example, if the inclusive UTC end-date test fails at Quality, the agent records `quality / blocked`, links the test result, and asks whether to fix the behavior under the approved plan or review an amendment. Once the agreed recovery passes on the new candidate, the agent can proceed to the authorized handoff.

## Review a design or infrastructure change

### Trace a CSV date-range change

Suppose the accepted roadmap requires CSV export to include only rows in the active region and the inclusive UTC date range. It preserves region-only export when dates are omitted and excludes changes to the CSV schema and reporting time-zone settings.

1. Open the **Traceability** tab. Choose the exact roadmap revision, CSV export task, and plan revision. Read the criteria and included and excluded scope, then open the roadmap task to check its context. [Delivery trace](../skills/overdrive-review/references/workspace-review.md#trace-a-task-from-requirements-to-delivery)
2. Open the linked plan scope. Inspect **Test cases** and verify the exact plan and terms in **Evidence** before Approve. Confirm that the trace’s planned IDs appear under the matching Quality rule. [Bind Design evidence](../skills/overdrive/references/approval-evidence.md#plan-approval)
3. Open the linked Design revision. Use **Flows** to follow validation, row selection, and the CSV writer. Expand **Data contract** to inspect the filters, and use **Test suite** to check inclusive boundaries, omitted dates, and invalid ranges. [Design review](../skills/overdrive-plan/references/system-design.md#prepare-the-system-design-review)
4. In **Codebase & infrastructure**, open the mapped export file to inspect its Design link and approved paths. Open a Terraform revision if the plan includes one. The trace shows when its candidate matches a saved code candidate. [Architecture traceability](../skills/overdrive-review/references/workspace-review.md#trace-code-to-requirements)

If the date-range requirement or exclusions change, the agent holds the saved stage and presents the amendment in Roadmap Review. An accepted amendment needs a matching approved plan before edits resume. [Revision and amendment rules](../skills/overdrive/references/task-state.md#draft-and-approved-versions)

For example, “Change the accepted CSV end date to exclusive” changes an approved criterion. If the task is at Implementation, expect `implementation / paused` while the corrected roadmap awaits the owner's decision. After the owner accepts the exact amendment, review the updated boundary tests at Approve before asking the agent to resume. [Amendment routing](../skills/overdrive/references/commands.md#route-amendments)

### Review infrastructure changes

For an infrastructure task with a saved Terraform plan, export the plan JSON into scratch and record it against the approved workflow. This example assumes a project-local Codex install and an existing `REPORT-INFRA` workflow receipt.

~~~sh
overdrive_dir="$PWD/.agents/skills/overdrive"
terraform show -json /path/to/reports.tfplan > .overdrive/scratch/reports-plan.json &&
  node "$overdrive_dir/scripts/infrastructure-evidence.mjs" \
    --stack reports-staging --revision I1 \
    --plan .overdrive/scratch/reports-plan.json \
    --workflow .overdrive/evidence/workflow/REPORT-INFRA.json
~~~

Open **Infrastructure** and inspect the changed resources, plan readiness, and Terraform checks. The linked task adds its own gate and verification evidence. Use state first for existing resource context, plan second, and AST third. The plan supplies proposed actions and readiness. Keep raw exports in scratch. [Infrastructure history](../skills/overdrive-review/references/recipes/terraform-evidence.md#save-infrastructure-history)

#### Review Terraform source without a state or plan export

From the worktree root, point `--source` to a local `.tf` file or a module directory. This uses the same project-local Codex installation.

~~~sh
node "$PWD/.agents/skills/overdrive/scripts/infrastructure-evidence.mjs" \
  --stack reports-staging --revision I2 --source stacks/reports
~~~

Open the saved revision in **Infrastructure**. It shows resource and data declarations, source locations, and explicit `depends_on` links. Use a plan export to review planned actions, implicit dependencies, or checks. Use `--ast` in place of `--source` if you already have compatible parsed JSON. [Terraform evidence recipe](../skills/overdrive-review/references/recipes/terraform-evidence.md)

## Follow Git changes live

From the worktree under review, start the local preview. Point `overdrive_dir` to the package loaded by your harness.

~~~sh
overdrive_dir="$PWD/.agents/skills/overdrive"
node "$overdrive_dir/scripts/workspace-review.mjs" --serve
~~~

Open the printed URL and select **Changes**. Expand a folder, then select a file to view its diff. A file with staged and unstaged edits shows both sections. Select **Refresh diff** after editing an open file. Use **Architecture → Changed files** to inspect the recorded changes for a saved candidate. Stop the preview with `Ctrl+C`. [Live review](../skills/overdrive-review/references/workspace-review.md#follow-git-changes-live)

## Resume or review a saved task

Open the worktree associated with the task. Read the checkpoint and any missing evidence first.

~~~text
$overdrive status REPORT-CSV
~~~

The status summary shows the stage, blocker, owner, next action, and any pending recurrence alerts. To continue delivery, send the resume command. It rechecks the saved approvals and candidate evidence.

~~~text
$overdrive resume REPORT-CSV
~~~

If you ask to change an accepted requirement in the same message, expect the agent to hold the saved stage while the roadmap amendment is reviewed. A change confined to approved plan terms goes to Approve. [Amendment routing](../skills/overdrive/references/commands.md#route-amendments)

If status shows `handoff / pending` with a saved commit and CI link, `resume` starts with that commit. Verify the listed checks and the authorized endpoint, then record the handoff receipt. [Resume Git handoff](../skills/overdrive/references/delivery.md#complete-git-handoff)

For a read-only audit of an existing candidate, use `review`. It reports findings, evidence gaps, and the next action.

~~~text
$overdrive review REPORT-CSV
~~~

Use `$overdrive review refresh` to rebuild a stale page from saved evidence. A stale check or decision still needs evidence that applies to the current candidate. [Review modes](../skills/overdrive-review/SKILL.md)

## Upgrade an existing Overdrive workspace

After [updating Overdrive](../README.md#update-from-github-main), use a project session that has loaded the updated skill. Start with Doctor to check the workspace layout.

~~~text
$overdrive wizard doctor
~~~

Run migration for an older or legacy layout, or when the upgraded package needs to rebuild the existing Review workspace. If Doctor reports a newer layout, load a compatible skill. If it reports an invalid marker, restore a valid one before proceeding.

~~~text
$overdrive migrate
~~~

Open `.overdrive/review/index.html` and check the Overview for evidence warnings. If you need to reconcile a particular task, use `$overdrive migrate <task>` with its ID. Otherwise, use `$overdrive status` to inspect the task queue. [Workspace migration](../skills/overdrive-migrate/SKILL.md#upgrade-the-workspace)

## Adopt work already in progress

From the worktree with the existing change, give the agent a task ID or a name that uniquely identifies it.

~~~text
$overdrive migrate Fix stale report filters
~~~

Overdrive links existing records, checks which approvals and verification evidence still apply, and reports where to continue. For example, missing evidence of a failing test before implementation remains an open gap. Follow the returned checkpoint and next action. [Task adoption](../skills/overdrive-migrate/SKILL.md#adopt-existing-work)

## Walk through a multi-task roadmap

~~~text
$overdrive review
~~~

For example, an accepted roadmap might have one of three tasks complete. The second task has passed Quality and is awaiting its required pull request merge. The third task depends on that merge. The walkthrough reports the second task at Git handoff, identifies the third as blocked, and names the merge owner and next step. [Progression Review](../skills/overdrive-review/references/progression.md)

## Check or set up a harness

In the session that will perform the edits, check the installed skill and worktree. For example, inspect Codex and then walk through the Plan stage for an existing task.

~~~text
$overdrive wizard doctor codex
$overdrive wizard walkthrough plan --task REPORT-CSV
~~~

Doctor reports package and runtime checks, workspace layout, adapter readiness, worktree policy, and the saved checkpoint. Walkthrough explains the next step, the evidence the stage produces, and whose decision is needed. Both are read-only. [Doctor and walkthrough](../skills/overdrive-wizard/references/doctor-walkthrough.md)

For hands-on coaching, send `$overdrive wizard walkthrough` and say “Guide me one step at a time using a CSV date-range change.” Wizard gives you the next message to send and what to expect in the result. Return with that result to continue. [Worked walkthrough](../skills/overdrive-wizard/examples/csv-date-range.md)

For example, to configure the Codex adapter for a project-local install, send this from the project session.

~~~text
$overdrive wizard setup --agent codex
~~~

Project setup creates a root `AGENTS.md` if needed or appends the Overdrive block once, preserving the existing instructions. Wizard reports the block and hook status separately. [Project instructions](../skills/overdrive-wizard/references/guardrail-setup.md#project-instructions)

If Codex reports pending trust, review the hook in `/hooks` and trust it if you approve. Then run `$overdrive wizard codex` to check registration and trust in that session. Follow the worktree policy instructions if you want required enforcement. [Overdrive Wizard](../skills/overdrive-wizard/SKILL.md) · [Guardrail setup](../skills/overdrive/references/guardrail-hook.md)

Wizard also reports which workers are configured, which are available in the current session, and whether there is a matching worker result for the worktree. Answer yes to its separate playbook prompt to save your preference for that harness and profile. To delegate later, send a request such as `$overdrive multi-agent resume REPORT-CSV`. [Multi-agent setup](../skills/overdrive-wizard/references/multi-agent-setup.md)

To change model routing only, ask `$overdrive wizard setup --agent oh-my-pi` to configure the reviewer model and give your preferred provider and model. Wizard shows the effective profile, role, and proposed native changes. If the role is shared, it identifies the affected workers before asking for approval. [Worker model settings](../skills/overdrive-wizard/references/worker-models.md)

## Install for a specific harness

From a local Hamon checkout, install for Claude Code in one project, or install for an oh-my-hermes worker’s Hermes profile. Replace the example project and profile paths with your own.

~~~sh
python3 install.py --local --agent claude-code --project /path/to/reporting-project
HERMES_HOME="$HOME/.hermes/profiles/reviewer" python3 install.py --local --agent oh-my-hermes
~~~

Open a session with the chosen agent or profile and run `$overdrive wizard`. Use the same `--agent`, scope, and profile when upgrading or uninstalling. [Harness paths](../README.md#harness-compatibility)

## Check or update a project install

From a Hamon source checkout, compare a managed project installation with the checkout before updating.

~~~sh
python3 install.py --local --check --agent codex --project /path/to/reporting-project
~~~

If the check reports a stale managed copy with no local changes, rerun with `--upgrade` in place of `--check`. The installer prints a rollback backup path. Reload the project's agent session and run `$overdrive migrate` to rebuild the saved review with the updated package. Use the same destination and profile at each step. [Install checks and rollback](../README.md#check-the-installed-copy)

## Uninstall from one project

Remove any Hamon registration that points to this project's copy. Use the current installer from a local Hamon checkout and pass the project directory explicitly. Replace the two example paths with your own. [Remove a harness registration](../skills/overdrive-wizard/references/guardrail-setup.md#remove-a-registration)

~~~sh
python3 /path/to/hamon/install.py --uninstall --agent claude-code --project /path/to/reporting-project
~~~

The installer prints `Uninstalled Overdrive` when it removes the managed package. Running the same command again reports `Overdrive is not installed`. If the receipt is missing or the files have changed, move the existing package aside to keep your copy. [Account-wide and custom installs](../README.md#uninstall)
