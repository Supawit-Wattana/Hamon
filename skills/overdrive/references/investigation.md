# Investigation and review

Choose a procedure by the result needed. Use Investigation for a question about existing behavior, Bug Finding for candidate review, Code Diagnosis for a specific unexplained symptom, and Technical RCA for a causal account and prevention. Return evidence and decisions to the calling stage through the task record.

## Read-only investigation

1. State the question and what evidence would settle it. Read repo instructions and start with the entry point that owns the behavior. Use the repo’s code navigation rules.
2. Trace the affected path from input to output through relevant files, calls, data, configuration, and tests. Check actual callers when a proposed requirement depends on current behavior. Use read-only inspection or authorized local observation to test the claim.
3. Record the answer, paths or commands supporting it, and any uncertainty that changes the next decision. Send missing facts back to research. Send human-owned decisions within the [grooming interview scope](grooming.md#grillme) to Grillme and other decisions to the relevant review step. Send a reproducible unexplained symptom to Code Diagnosis.

## Bug Finding

1. Scope review to the approved behavior and the candidate diff. Give the reviewer the plan version, base, candidate revision or exact diff, affected paths, and test results. Use the reviewer designated in the approved plan.
2. Examine changed boundaries and relevant callers for concrete behavior regressions, missing coverage, failure handling, and compatibility breaks. Trace suspected defects to an actual trigger. Record the location, trigger, expected and actual behavior, impact, and evidence. Label unconfirmed hypotheses.
3. Use the [implementation decision order](delivery.md#choose-the-implementation) to check whether the diff duplicates a rule, bypasses its owner, or adds avoidable abstractions or dependencies. Trace the impact on callers. Report optional simplifications as nonblocking suggestions when the candidate meets the approved behavior and Quality rules.
4. Give each reported defect or rule failure a disposition of fixed, disproved, deferred with a linked roadmap item, or still blocking. Route credible blockers that need evidence to Code Diagnosis. An out-of-scope issue may be deferred if it leaves the agreed handoff viable. Evaluate the findings at the Quality gate.

## Code Diagnosis

1. Identify the observed versus expected behavior and the affected revision or environment. Reproduce it with a local test or trace when possible. Use existing logs or profiling evidence when a reproduction is impractical.
2. Trace the first divergence along the affected path. State one falsifiable hypothesis at a time and collect the smallest observation that can support or rule it out. Keep confirmed causes separate from hypotheses.
3. Record the reproduction or trace, the cause or remaining uncertainty, and the next action. At a blocked boundary, keep the saved stage and ask the owner how to proceed. Use test-first delivery for a fix within scope, Approve for changed plan behavior, and Roadmap Review for changed roadmap scope. [Stage transitions](task-state.md#stage-transitions)

For a live observation, record the revision, environment, trigger, time window, and expected signal. Capture the minimum useful local trace, profile, or log. For an existing capture, first match it to the reported incident and revision. Follow the operation across the relevant timestamps and boundaries. State where gaps in the capture affect the conclusion. Keep sensitive payloads out of the task record.

For a reported slowdown, measure the same workload before and after the scoped fix and rerun its regression checks. Use [bounded experiments](experiments.md) when the approved task calls for multiple trials to improve a target metric.

## Recurring issues and rework

1. At a gate, stage change, pause, or handoff, record each new material issue or instance of unplanned rework in the active task record or its existing finding. Capture the stage or affected check, symptom, impact, and a link to the evidence or decision. Preserve each observation's evidence in a separate file under `.overdrive/evidence/`.
2. Compare the observation with entries in the same task and related `.overdrive/tasks/` records or their linked handoffs. Reuse a stable pattern key for the same failure mechanism or unmet condition in comparable circumstances. Describe a recurring symptom as such when its cause is still unknown. Give each distinct episode a stable occurrence ID and reuse it when resuming or repeating a report. A failure that returns after a fix or a distinct corrective attempt can qualify. Duplicate reports, a retry of the same unresolved check, expected TDD failures, and approved scope changes alone do not count.
3. Run the helper at the task update. When it reports `pending: true` after two verified occurrences, surface the pattern in the current conversation at the next progress update, pause, or handoff, whichever comes first. Notify the user immediately if the pattern needs their decision or blocks progress. Include what repeated, the count and evidence links, the impact on the current task, and the recommended next action and owner.
4. After reporting the pattern, acknowledge it and link the returned alert receipt from the task record. Record later occurrences against the same pattern. Supply a stable `change` ID when a mitigation fails, the issue reopens, or impact or next action changes materially after an acknowledged alert. Use the [Technical RCA](#technical-rca) criteria to route diagnosis. Link an existing prevention task or propose it for grooming under the ordinary review path. A recurrence alert leaves approved scope, gate decisions, and delivery authorization with their existing owners.

Run the commands from the Git worktree with an already saved evidence file. Replace `<installed-overdrive>` with the absolute path of the package loaded by the active harness.

~~~shell
recurrence="<installed-overdrive>/scripts/recurrence.mjs"
node "$recurrence" record '{
  "pattern": "quality-run-uses-old-candidate",
  "occurrence": "T2/quality-run-57",
  "task": "T2",
  "stage": "Quality",
  "symptom": "Hosted run 57 tested the previous candidate.",
  "impact": "The current candidate needs a new verifier run.",
  "evidence": ".overdrive/evidence/T2/quality-run-57.json"
}'
node "$recurrence" inspect quality-run-uses-old-candidate
# After reporting a pending alert in the conversation:
node "$recurrence" acknowledge quality-run-uses-old-candidate
~~~

The helper compares occurrence IDs and evidence digests for the supplied pattern. Save evidence that identifies each attempt so a copied report cannot produce a second occurrence. If a previous finding has durable evidence, record it once using its original occurrence ID. Omit excluded observations or pass `classification` as `retry`, `expected-red`, or `approved-scope-change`. Link the returned observation path from the finding. Repair or restore evidence listed in `unavailableEvidence` before relying on those observations.

For a material change without a new occurrence, set `classification` to `material-change` and record evidence for the change. For a new occurrence that also changes the situation materially, use the ordinary classification. Pass the recorded `change` ID as the final argument to `inspect` or `acknowledge` for that alert. Receipts persist under `.overdrive/evidence/recurrence/`, so later sessions can recover or deduplicate alerts. Carry the receipts and their source evidence with the task records when moving to a different worktree. `inspect` is read-only and can be used during status or review.

After an interruption, the [checkpoint helper](commands.md#inspect-or-resume-a-task) discovers pending alerts without a pattern ID. Use its total and short evidence links to report the pending items. During writable delivery, acknowledge each alert after reporting it.

### Turn recurrence into a regression scenario

When the human authorizes prevention work, add a reproducible scenario to the workflow evaluation. Use a sanitized or synthetic fixture. Capture starting task state, triggering action, expected checkpoint and owner, and the evidence that would show the old failure. Put executable transition cases alongside the [workflow scenarios](../tests/workflow.test.mjs). The [recurrence tests](../tests/recurrence.test.mjs) exercise independent checkpoint processes, evidence deduplication, and saved alerts. For agent decisions that need a human evaluation, record the same inputs and expected observable decision in the improvement task.

Run the scenario on the current baseline before revising the workflow. For a metric task, compare baseline and trials against the same scenarios, scoring, and regression checks from the approved plan. Attach outcomes to the task and apply the ordinary roadmap, plan, and Quality rules to any proposed change. [Bounded experiments](experiments.md)

## Technical RCA

Use for serious, recurring, or cross-component failures. Build a short causal account from the trigger through the contributing conditions to the observed impact. Identify where earlier detection or checks missed it. Cite evidence for each confirmed link and label open hypotheses. Record the current fix or mitigation, the proposed prevention, how to verify recurrence is prevented, and the owner or decision needed. Link prevention outside the current fix to a roadmap task. The RCA proposes follow-up work and gate changes through the ordinary review path.
