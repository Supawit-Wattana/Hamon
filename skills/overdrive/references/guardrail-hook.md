# Overdrive guardrail hooks

The hooks use one policy and one worktree state file across the supported harnesses. They check structured file changes in an opted-in local Git worktree.

1. Test and production edits require a recorded human approval matching the current roadmap and plan.
2. Editing, deleting, renaming, or replacing a test present at the start of the task requires an exact-path correction record citing the approved requirement and the conflict.
3. Production edits require failing-test evidence for the current plan and matching hashes for the tests that established the failure. Apply and run tests before submitting a separate production edit.
4. In required mode, schema 3 and later require the verified Blueprint before covered edits and the approved assertion failure before production edits.

## Project instructions

See [the setup guide](../../overdrive-wizard/references/guardrail-setup.md#project-instructions).

## Register in your harness

See [the setup guide](../../overdrive-wizard/references/guardrail-setup.md#register-in-your-harness).

## Verify the setup

See [the setup guide](../../overdrive-wizard/references/guardrail-setup.md#verify-the-setup).

## Remove a registration

See [the setup guide](../../overdrive-wizard/references/guardrail-setup.md#remove-a-registration).

## Opt in for one worktree

For new enforced worktrees, register and trust the adapter, then save `.overdrive/guardrail-policy.json` with the worktree's test and production patterns.

```json
{
  "required": true,
  "test_patterns": ["tests/*", "*.test.ts"],
  "production_patterns": ["src/*"]
}
```

After plan approval, use the [activation and release commands](../../overdrive-implement/references/implementation-evidence.md#required-guardrail-mode). A required idle worktree blocks covered edits. Keep the generated active `.overdrive/guardrail.json` out of Git.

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
- After observing the expected failure, add `red` with the active `plan`, the test `command`, an `evidence` reference to the saved result, and `test_sha256`, a map from the relevant test paths to their SHA-256 digests. For example, get the digest with `shasum -a 256 tests/test_pricing.py`. In required mode attach the approved revision digests and the structured result proof. Update evidence after rerunning changed tests. Refresh the active references and human approval when the roadmap or plan changes. [Test-first evidence](../../overdrive-implement/references/implementation-evidence.md#required-guardrail-mode)
- When the task hands off, closes, or pauses for a different task in the same worktree, archive the checkpoint in its task record and remove the active state file. On resume, restore state after checking the approved references and evidence against the working tree. For required worktrees, use activate and release for these state transitions and keep the standing policy in place.

The hooks check recorded approvals and evidence for the listed tools. Final candidate verification checks test-first and existing-test correction evidence for classified paths regardless of the editing tool. The task record and reviewer establish whether the cited failure or requirement conflict is valid. Apply the roadmap's Quality rules to all task changes and Git operations. [Candidate verification](quality-evidence.md#candidate-and-quality) · [Codex tool coverage](https://learn.chatgpt.com/docs/hooks#tool-coverage)
