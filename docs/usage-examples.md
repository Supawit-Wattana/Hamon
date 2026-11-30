# Hamon Overdrive usage examples

Send these prompts to your coding agent from the project worktree. Send one message at a time and wait at each review step. Replace the example task IDs and versions with the ones the agent presents. For a list of commands, send `$overdrive help`. [Install Hamon Overdrive](../README.md#install) · [Command reference](../skills/overdrive/references/commands.md)

## Open the review workspace

After `$overdrive init`, open `.overdrive/review/index.html` in your browser. **Hamon Overdrive Review** opens on Overview. As you collect evidence, use the Roadmap, Design, Architecture, and Infrastructure as Code tabs to inspect the relevant revision or candidate.

To keep the review page dark while your device is in light mode, choose **Dark** in the header’s **Theme** selector. Choose **System default** to follow the device again. [Theme settings](../skills/overdrive/references/workspace-review.md#theme)

## Deliver a new feature

This example adds CSV export with a local commit as the agreed Git endpoint. Start by preparing the worktree's `.overdrive/` storage.

~~~text
$overdrive init
~~~

Give the agent the desired behavior and constraints.

~~~text
$overdrive groom Add CSV export to the report. Export the filtered rows, include a header, and cover an empty result and fields that contain commas. Use a local commit for handoff.
~~~

Open **Roadmap** in Hamon Overdrive Review. Check the acceptance criteria and the Approve and Quality rules for version `R1`. If it matches your intent, send a decision like this.

~~~text
I accept roadmap R1 and its Approve and Quality rules as presented in the linked roadmap review.
~~~

Use the task ID from that roadmap to request the plan.

~~~text
$overdrive plan REPORT-CSV
~~~

Review the exact plan version, scope, tests, required checks, and Git endpoint. If you approve the plan and the local commit it specifies, send a decision like this.

~~~text
I approve plan P1 for REPORT-CSV and authorize the local commit described in that plan.
~~~

Ask the agent to execute the approved task. Implementation starts with Floorplan and test-first work. A successful handoff report includes the verification evidence, Git reference, and next action. If a gate or prerequisite is open, the agent reports where work stopped. [Delivery workflow](../skills/overdrive/references/delivery.md)

~~~text
$overdrive run REPORT-CSV
~~~

## Resume or review a saved task

Open the worktree associated with the task. Read the checkpoint and any missing evidence first.

~~~text
$overdrive status REPORT-CSV
~~~

To continue delivery, send the resume command. It rechecks the saved approvals and candidate evidence before continuing. A changed plan goes back to the Approve gate when its prior approval no longer applies.

~~~text
$overdrive resume REPORT-CSV
~~~

For a read-only audit of an existing candidate, use `review`. It reports findings, evidence gaps, and the next action.

~~~text
$overdrive review REPORT-CSV
~~~

## Upgrade an existing Overdrive workspace

After [updating Overdrive](../README.md#update-from-github-main), use a project session that has loaded the updated skill.

~~~text
$overdrive migrate
~~~

Open `.overdrive/review/index.html` and check the Overview for evidence warnings. If you need to reconcile a particular task, use `$overdrive migrate <task>` with its ID. Otherwise, use `$overdrive status` to inspect the task queue. [Workspace migration](../skills/overdrive/subskills/overdrive-migrate/SKILL.md#upgrade-the-workspace)

## Adopt work already in progress

From the worktree with the existing change, give the agent a task ID or a name that uniquely identifies it.

~~~text
$overdrive migrate Fix stale report filters
~~~

Overdrive links existing records, checks which approvals and verification evidence still apply, and reports where to continue. For example, missing evidence of a failing test before implementation remains an open gap. Follow the returned checkpoint and next action. [Task adoption](../skills/overdrive/subskills/overdrive-migrate/SKILL.md#adopt-existing-work)

## Walk through a multi-task roadmap

~~~text
$overdrive review
~~~

For example, an accepted roadmap might have one of three tasks complete. The second task has passed Quality and is awaiting its required pull request merge. The third task depends on that merge. The walkthrough reports the second task at Git handoff, identifies the third as blocked, and names the merge owner and next step. [Progression Review](../skills/overdrive/subskills/overdrive-review/references/progression.md)

## Check or set up a harness

In the session that will perform the edits, check the current harness first.

~~~text
$overdrive wizard
~~~

For example, to configure the Codex adapter for a project-local install, send this from the project session.

~~~text
$overdrive wizard setup codex
~~~

If Codex reports pending trust, review the hook in `/hooks` and trust it if you approve. Then run `$overdrive wizard codex` to check registration and trust in that session. Follow the worktree policy instructions if you want required enforcement. [Overdrive Wizard](../skills/overdrive/subskills/overdrive-wizard/SKILL.md) · [Guardrail setup](../skills/overdrive/references/guardrail-hook.md)

## Install for a specific harness

From a local Hamon checkout, install for Claude Code in one project, or install for an oh-my-hermes worker’s Hermes profile. Replace the example project and profile paths with your own.

~~~sh
python3 install.py --local --agent claude-code --project /path/to/reporting-project
HERMES_HOME="$HOME/.hermes/profiles/reviewer" python3 install.py --local --agent oh-my-hermes
~~~

Open a session with the chosen agent or profile and run `$overdrive wizard`. Use the same `--agent`, scope, and profile when upgrading or uninstalling. [Harness paths](../README.md#harness-compatibility)

## Uninstall from one project

Remove any Hamon registration that points to this project's copy. Use the current installer from a local Hamon checkout and pass the project directory explicitly. Replace the two example paths with your own. [Remove a harness registration](../skills/overdrive/references/guardrail-hook.md#remove-a-registration)

~~~sh
python3 /path/to/hamon/install.py --uninstall --agent claude-code --project /path/to/reporting-project
~~~

The installer prints `Uninstalled Overdrive` when it removes the managed package. Running the same command again reports `Overdrive is not installed`. If the receipt is missing or the files have changed, move the existing package aside to keep your copy. [Account-wide and custom installs](../README.md#uninstall)
