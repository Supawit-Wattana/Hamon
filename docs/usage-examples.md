# Examples for your Hamon project

These examples use your Hamon/Overdrive/Spin workflow and the shared review UI. Send prompts as agent messages. Replace paths and IDs with those returned for the work you are reviewing.

The [shared guardrails](user-guide.md#guardrails-and-project-settings) apply throughout: reuse decisions for their exact terms, preserve required checks and continue independent authorized work. These examples do not enable hooks or grant acceptance, implementation or Git authority.

## Milestones and execution tasks

Start a change by explaining the problem in Hamon. Accept the requirements, hand them through Spin to Overdrive, review the milestone direction, then approve one plan per milestone. Track smaller tasks in **Plan → Tasks**. The [user guide](user-guide.md) walks through each step.

## Explore a further review improvement

```text
$hamon develop Review the current Hamon Review experience with a large project.
Use the existing compact layout, pagination and milestone/task separation as
working behavior to preserve. Identify remaining user problems and propose
requirements before implementation. Keep testing in hamon-workbench.
```

Ask for the proposed feature list, acceptance criteria, scope, stack and deployment direction. Research or a small POC can answer uncertainty. Review the proposal before treating it as an approved change.

## Check the current review UI

For a candidate that changes the viewer, use the plan's manual steps. These are useful journeys through the current interface:

| Area | Try |
|---|---|
| Current work | Read the active task and next action; expand Required holds and open the milestone plan. |
| Needs review | Scroll the queue and reach a later action with the keyboard. |
| Requirements | Move between pages and follow an exact revision link. |
| Exchanges | Move between pages, filter the list, expand a question, and inspect its next action and supporting evidence. |
| Roadmap and Plan | Inspect milestone direction in Roadmap, then that milestone's smaller tasks in Plan. |
| Narrow screens | Read the grouped exchange details and reach navigation/actions without horizontal page overflow. |

The populated review demo contains synthetic reporting data. It can exercise these controls, but its progress and approvals do not establish the result of a real project test.

## Return manual feedback

```text
I tested <candidate or handoff ID> in the local review at <URL>.
I opened <view> and performed <steps>.
Expected: <the agreed result>.
Observed: <what happened>.
Please record this feedback against that candidate and explain the next action.
```

Include an error or screenshot when it helps. Report what you observed; leave untested steps untested. A failure against unchanged requirements belongs to Overdrive recovery. A request for different behavior goes through Hamon and Spin.

## Clarify a saved decision

```text
$spin ask Check the accepted direction for roadmap milestones and Plan tasks.
If our saved requirements already settle this, cite them and continue the
requesting workflow. Ask me only if a product decision is still needed.
```

Spin carries the context and answer. It does not replace the requirement owner or approve a plan. Use `$spin status` or `$spin resume <exchange-id>` to follow an unresolved exchange.

## Resume a milestone

```text
$overdrive resume <milestone-id>
```

Ask the agent to show the governing plan, current task, required holds, work that can continue, and next owner/action. Keep completed tasks and existing evidence. An interruption alone does not require restarting the whole workflow.

## Handle a failed check or export

```text
Inspect the failed result for <milestone-id>. Explain whether the product
failed its agreed behavior or the test could not run. Preserve the required
checks, repair the unchanged approved environment within scope, and rerun the
relevant checks. Continue independent authorized work and report any failed
review export separately.
```

A test that never ran has an unobserved outcome. A stale page or failed audit export does not create a delivery gate; an explicitly requested export still needs an honest failure report. Changing the agreed behavior or verifier uses the owning amendment review.

## Read-only review or interactive decisions

Use `$spin review refresh` when you want a saved HTML review for a browser or VS Code. Use `$spin review serve` for the local interactive UI and live Git diffs. Follow the printed path or URL; avoid relying on a port from an earlier session.

For a decision, inspect the saved revision and terms, then submit the specific action offered to you. The decision records your intent; it does not execute the implementation or a Git operation.

## Earlier examples

<a id="worked-examples-by-skill"></a>
<a id="open-the-review-workspace"></a>
<a id="read-the-current-workspace-context"></a>
<a id="use-the-compact-review-controls"></a>
<a id="explore-saved-roadmap-revisions"></a>
<a id="deliver-a-new-feature"></a>
<a id="review-a-design-or-infrastructure-change"></a>
<a id="trace-a-csv-date-range-change"></a>
<a id="review-infrastructure-changes"></a>
<a id="follow-git-changes-live"></a>
<a id="resume-or-review-a-saved-task"></a>
<a id="upgrade-an-existing-overdrive-workspace"></a>
<a id="adopt-work-already-in-progress"></a>
<a id="walk-through-a-multi-task-roadmap"></a>
<a id="check-or-set-up-a-harness"></a>
<a id="install-for-a-specific-harness"></a>
<a id="check-or-update-a-project-install"></a>
<a id="uninstall-from-one-project"></a>
<a id="hamon-project-stages"></a>

The [reporting and legacy task examples](legacy-task-examples.md) retain the older CSV, task-checkpoint, Terraform and harness walkthroughs. Use them when that record type or scenario is relevant. They do not define the requirements or delivery endpoint for your Hamon project.
