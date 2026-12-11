# Work with a small context window

## Start with the checkpoint

Use the bundled verifier from the task worktree.

For milestone work, use `node <installed-overdrive>/scripts/workflow.mjs milestone inspect MID --compact` and retain its typed milestone/task identity. The explicit `checkpoint TASK_ID --compact` form below remains the saved legacy task route; do not reinterpret a matching milestone ID as that task.

~~~sh
workflow="<installed-overdrive>/scripts/workflow.mjs"
node "$workflow" checkpoint TASK_ID --compact
~~~

Omit the ID to see task selection and queue counts. The compact view preserves the saved stage, next action, blocker, owner, gate observations, and evidence references. When approval verifies, `terms` adds the exact acceptance criteria, approved scope, and Git endpoint within their size limits. `terms.omitted` identifies fields to read from the linked proofs. Queue, warning, recurrence, and sync-issue lists show one item with their original counts. `more` identifies lists to expand using `checkpoint` without the flag. A paused or unverified checkpoint still requires its governing decision or proof.

1. Work on the next eligible behavior, test scenario, or decision. Read the exact criterion, scoped file sections, and relevant test evidence. Reserve space for tool results and the handoff summary.
2. Keep full logs in the existing evidence location. Bring the failed assertion, verifier summary, and source path into context. Expand when a dependency crosses the current scope, sources disagree, or omitted evidence can affect the decision.
3. Save the verified result, next action, and owner through the existing checkpoint procedure. When starting a fresh session, reload the checkpoint and exact evidence for the next step. Apply the usual [delivery and gate rules](resume.md#inspect-or-resume-a-task).

## Evaluate an improvement

Run the repeatable CSV date-range and cross-component comparison from the Hamon repository.

~~~sh
node --test --test-reporter=spec --test-name-pattern='compact checkpoint' skills/overdrive/tests/workflow.test.mjs
~~~

The fixtures compare the full and compact views at a paused plan, candidate review, candidate drift, and verified handoff. The diagnostics report delivered UTF-8 bytes for the full checkpoint alone, the full checkpoint plus its separate approval and criteria reads, and the compact checkpoint with those terms bundled. The test checks decision parity and the bundled byte saving. These values describe tool output. A model evaluation separately measures input and tool-output tokens, elapsed time through handoff, rework, and missed constraints.

For recursive self-improvement, start from a [repeatable issue](investigation.md#turn-recurrence-into-a-regression-scenario), freeze the evaluator and fixtures, and follow the [approved trial budget](experiments.md). Test one change at a time in the approved scope. Compare against the current baseline and require the same gate decisions and regression outcomes. Present the winning candidate and any tradeoffs through the owning review before adopting it as the next baseline.
