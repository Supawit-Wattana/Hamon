# Checkpoint evidence

For new milestone delivery, state is in `.hamon/delivery/milestones/` and writes use the [milestone checkpoint and lifecycle commands](milestone-workflow.md#agent-cli). The `.hamon/delivery/tasks/` checkpoint forms below preserve saved legacy tasks.

## Task checkpoints

Use the [checkpoint writer](task-state.md#record-a-checkpoint) to update `.hamon/delivery/tasks/<task-id>.json`. The viewer also reads older `overdrive-checkpoint` blocks when a task has no JSON checkpoint.

```overdrive-checkpoint
{
  "schemaVersion": 3,
  "stage": "quality",
  "status": "blocked",
  "owner": "Delivery owner",
  "next": "Rerun the required export check",
  "blocker": "The export check failed",
  "recovery": {"stage": "implementation", "rule": "CSV-RANGE", "condition": "Owner confirms scoped recovery"},
  "workflow": ".hamon/evidence/workflow/T1.json"
}
```

Use `groom`, `grind`, `plan`, `implementation`, `review`, `quality`, `handoff`, or `done` for `stage` and `pending`, `in-progress`, `blocked`, `paused`, or `done` for `status`. A readiness decision can hold `grind` with `groom` as the recovery stage. Add the exact candidate digest in `candidate` when available. Set `checks` to the saved check receipt if its path differs from the standard location next to the workflow receipt.

In Groom and Grind, `roadmapDraft` holds the whole-file proof of the frozen working snapshot. Use `roadmap` for the accepted revision. Overview's **Needs review** shows delivery roadmap drafts that pass the readiness check. Paper-only snapshots remain available in Roadmap history and keep their open decisions visible.

Use `done` in both fields after verifying the delivery receipt. Record `workflow`, `candidate`, and the worktree-relative `handoff` receipt path in that checkpoint. Save `commit` as soon as the Git candidate exists and use `handoff / pending` while hosted checks are running. Give every hold an `owner`, `next`, `blocker`, and structured `recovery`. Older checkpoints remain readable and their unverified completion claims appear for reconciliation.

Use the whole-file acceptance proof returned by `roadmap-accept` in `roadmap` when the task adopts that roadmap. An approved receipt for an earlier roadmap stays associated with its historical evidence. Live authorization requires a receipt matching the bound roadmap and respects holds at every stage. Save the whole-file `findings` proof with the reviewed candidate. [Candidate findings evidence](quality-evidence.md#record-candidate-findings)

Link the human Quality decision as a whole-file `qualityDecision` proof. The proved JSON contains `task`, `workflow`, `candidate`, `planSha256`, `termsSha256`, `outcome` (`approved` or `changes-requested`), `by`, and `reference`. The viewer reports check verification, the human decision, and Git handoff. The verifier blocks Quality and handoff on a current request for changes. [Quality verification](quality-evidence.md#candidate-and-quality)

Link an optional `contextDispatch` whole-file proof from `.hamon/evidence/context/`. Status shows the saved route, role, and observed model when available. Keep the receipt body limited to dispatch metadata. [Context dispatch evidence](worker-context.md#save-dispatch-evidence)

## Checkpoint consistency

Save the required evidence, verify it, update the checkpoint, then refresh the review. During refresh, the helper compares saved task records with their linked receipts and includes any mismatch in Overview warnings with its path and owner. An exact verified handoff saved before the checkpoint advanced is reported for reconciliation. The checkpoint stays at its recorded stage until the agent verifies the receipt and saves the update during authorized work.

`$overdrive status <task>` compares that task's saved checkpoint, linked receipts, and proved inputs with their fingerprint embedded in the generated review. For a linked Design revision, it checks the Design source as well as the snapshot and any decision proof. `reviewSync` reports `current`, `stale`, `missing`, or `unverified`. `current` means the page reflects those saved records, including any outstanding evidence warnings. Refresh and reload after a stale or missing page. Use the normal Git candidate checks for worktree edits.

## Spin communication

Schema 4 checkpoints add the exact requirements binding and a spinHolds array of immutable request proofs. New handoff roadmaps require schema 4; genuinely legacy schema-3 writes remain supported but cannot carry new fields. Effective open exchanges are independently derived, so omitting a hold pointer cannot authorize delivery. Preserve the stage and existing evidence while paused or blocked.

A cancelled blocking Spin question can be settled by its named owner through the immutable per-task `dispose` record in [Spin exchanges](../../spin/references/exchanges.md). Every other open question remains effective. Live gates derive canonical card links, including direction, even when the checkpoint omits those links.
