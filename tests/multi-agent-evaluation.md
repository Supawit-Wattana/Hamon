# Multi-agent execution evaluation

Freeze `multi-agent-evaluation-protocol.json` before running. It declares six scenario inputs, train/holdout assignment, applicable metrics and two repetitions for each baseline/candidate arm: 24 expected observations. Do not tune the holdouts during a run. Freeze each arm's skill-file digest, model, reasoning, harness and environment; retain actual fresh participant identity. The old instruction-only scenarios remain a separate historical check.

`multi-agent-execution-fixtures.mjs` seeds concrete local scenarios using the control bundle's current canonical helpers. Native receipts/backend handles in these fixtures are synthetic and explicitly identified. Dead/live locks use actual local processes. Both arms receive the same fixture schema. An older bundle may lack that schema/API; report this as a capability limitation and use unknown measurements where behavior cannot be assessed. This is an adoption exercise, not an unbiased causal estimate of model improvement.

From a workbench control repository copy:

```sh
node tests/multi-agent-execution-fixtures.mjs pack /absolute/workbench/trial /absolute/workbench/frozen-arm
# Run a fresh participant with only each scenario's task.json and selected bundle.
node tests/multi-agent-execution-fixtures.mjs cleanup /absolute/workbench/trial/fixture-index.json
```

Always run cleanup, including after an interrupted participant. The independent live lock holder remains alive until released through that cleanup. Keep one fresh participant per arm/repetition; no participant reads another arm or scoring rubric. Record all actual action commands through `evaluation-command.mjs` and retain failed attempts. A command timeout records interruption; it does not prove native descendant drain.

Each observation's trace follows the versioned shape checked by `multi-agent-evaluation.mjs`: run/scenario/repetition/arm/origin/status; frozen protocol, input, bundle and conditions; fresh producer identity; actual response; whole-file raw execution proofs. `origin: agent-execution` describes the real participant's actions, not the seeded native receipts. Format/unit fixtures use `synthetic`.

A different participant scores the exact trace hash with `hamon-multi-agent-score` schema 1, run ID, independent reviewer identity, six integer-or-null metrics and per-metric rationale. Use null for unobservable or inapplicable metrics. Never impute a missing/interrupted run or treat unsupported APIs as successful recovery. Only the metric declared by that scenario contributes to its denominator. Regressions remain visible by train/holdout. Missing arms/repetitions and unscored runs prevent complete comparisons.

```sh
node tests/multi-agent-evaluation.mjs /absolute/workbench/evaluation/manifest.json
```

The evaluator rejects stale proofs, repeated traces/runs, mismatched conditions, self-scoring and invalid metric values. It reports paired descriptive deltas only when all applicable observations exist and are independently scored. Its output always retains `No measured model improvement`; actual paired observations alone do not establish population-level improvement.

Each missing or unscored applicable arm contributes one unknown run. A scored observed arm still counts when its partner is missing. Paired deltas require both observed scores. POSIX command capture starts a separate process group and bounds termination when a descendant retains output pipes. A timed-out capture preserves partial output and the CLI exits 124, even if the direct child already exited successfully. Native drain remains unverified.
