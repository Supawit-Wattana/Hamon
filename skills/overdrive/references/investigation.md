# Investigation and review

Use these playbooks locally or alongside the relevant method from the [companion loader](companions.md). Return evidence and decisions to the calling stage through the task record.

## Read-only investigation

1. State the question and what evidence would settle it. Read repo instructions and start with the entry point that owns the behavior. Use the repo’s code navigation rules.
2. Trace the affected path from input to output through relevant files, calls, data, configuration, and tests. Check actual callers when a proposed requirement depends on current behavior. Use read-only inspection or authorized local observation to test the claim.
3. Record the answer, paths or commands supporting it, and any uncertainty that changes the next decision. Send missing facts back to research. Send decisions only the human can settle to Grillme. Send a reproducible unexplained symptom to Code Diagnosis.

## Bug Finding

1. Scope review to the approved behavior and the candidate diff. Give the reviewer the plan version, base, candidate revision or exact diff, affected paths, and test results. Use the reviewer designated in the approved plan.
2. Examine changed boundaries and relevant callers for concrete behavior regressions, missing coverage, failure handling, and compatibility breaks. Trace suspected defects to an actual trigger. Record the location, trigger, expected and actual behavior, impact, and evidence. Label unconfirmed hypotheses.
3. Give every finding a disposition of fixed, disproved, deferred with a linked roadmap item, or still blocking. Route credible blockers that need evidence to Code Diagnosis. An out-of-scope issue may be deferred if it leaves the agreed handoff viable. Evaluate the full set of findings at the Quality gate.

## Code Diagnosis

1. Identify the observed versus expected behavior and the affected revision or environment. Reproduce it with a local test or trace when possible. Use existing logs or profiling evidence when a reproduction is impractical.
2. Trace the first divergence along the affected path. State one falsifiable hypothesis at a time and collect the smallest observation that can support or rule it out. Keep confirmed causes separate from hypotheses.
3. Record the reproduction or trace, the cause or remaining uncertainty, and the next action. Preserve missing prerequisites with a resume condition if blocked. A fix within scope returns to test-first implementation. Changed approved behavior returns to the Approve gate. Changed roadmap scope returns to grooming.

## Recurring issues and rework

1. At a gate, stage change, pause, or handoff, record each new material issue or instance of unplanned rework in the active task record or its existing finding. Capture the stage or affected check, symptom, impact, and a link to the evidence or decision. Keep the first occurrence so it can be matched later.
2. Compare the new observation with relevant entries in the same task and related `.overdrive/tasks/` records or their linked handoffs. Match on the same failure mechanism or the same unmet condition in comparable circumstances. Flag a pattern after two evidenced, distinct occurrences. A failure that returns after a fix or after a distinct corrective attempt can qualify. Duplicate reports, a retry of the same unresolved check, expected TDD failures, and approved scope changes alone do not count. Describe a recurring symptom as such when its cause is still unknown.
3. Surface a new pattern in the current conversation at the next progress update, pause, or handoff, whichever comes first. Notify the user immediately if the pattern needs their decision or blocks progress. Include what repeated, the number of observed occurrences and their evidence links, the impact on the current task, and the recommended next action and owner.
4. Record the alert with its evidence in the existing task record and use linked prior alerts to avoid repeating it across sessions or tasks. Add subsequent occurrences to the evidence. Alert again if a mitigation fails, the issue reopens, or the impact or next action changes materially. Use the existing [Technical RCA](#technical-rca) criteria to route diagnosis. Link an existing prevention task or propose it for grooming under the ordinary review path. A recurrence alert leaves approved scope, gate decisions, and delivery authorization with their existing owners.

### Turn recurrence into a regression scenario

When the human authorizes prevention work, add a reproducible scenario to the workflow evaluation. Use a sanitized or synthetic fixture. Capture starting task state, triggering action, expected checkpoint and owner, and the evidence that would show the old failure. Put executable transition cases alongside [workflow scenarios](../tests/workflow.test.mjs). For agent decisions that need a human evaluation, record the same inputs and expected observable decision in the improvement task.

Run the scenario on the current baseline before revising the workflow. If the task uses Autoresearch, compare baseline and trials against the same scenarios, scoring, and regression checks from the approved plan. Attach outcomes to the task and apply the ordinary roadmap, plan, and Quality rules to any proposed change. [Bounded experiments](experiments.md).

## Technical RCA

Use for serious, recurring, or cross-component failures. Build a short causal account from the trigger through the contributing conditions to the observed impact. Identify where earlier detection or checks missed it. Cite evidence for each confirmed link and label open hypotheses. Record the current fix or mitigation, the proposed prevention, how to verify recurrence is prevented, and the owner or decision needed. Link prevention outside the current fix to a roadmap task. The RCA proposes follow-up work and gate changes through the ordinary review path.
