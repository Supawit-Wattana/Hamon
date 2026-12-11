# Upgrade a workspace and reconcile a CSV task

The worktree already has a legacy `.overdrive/` directory, a CSV task stored in Markdown, and uncommitted export changes. The upgraded skill is loaded from the intended project.

```text
$overdrive migrate
```

Expect `.hamon/` layout 4, a retained original and manifest under `.hamon/migrations/`, a Review link when its best-effort refresh succeeds, and warnings for anything unresolved. Historical paths resolve through aliases; saved bytes and approval meaning remain unchanged. The saved task, proofs, source changes, and Git index are preserved. Inspect **Overview** for the affected paths.

Suppose Overview reports that `CSV-DATE-RANGE-1F23F664AF9F` is saved at Implementation but has no verifiable pre-edit RED result.

```text
$overdrive migrate CSV-DATE-RANGE-1F23F664AF9F
```

The agent traces the saved plan and worktree, carries forward the approval only if it still verifies, and records the unresolved RED evidence on the checkpoint at its saved stage. The original Markdown remains available as a source. A green run on the current changes cannot establish failure on the approved baseline.

Stop at the adoption report. Priya owns the decision if the approved evidence rules require a recovery choice. Use `resume` only after the next delivery action is authorized and ready. [Upgrade](../references/recipes/upgrade-workspace.md) · [Task adoption](../references/recipes/adopt-task.md)
