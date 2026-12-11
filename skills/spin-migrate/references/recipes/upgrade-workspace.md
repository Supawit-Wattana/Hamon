# Upgrade the workspace

**Use when** the owner explicitly requests migration of an existing workspace to the layout supported by the loaded package. Spin Migrate owns the mechanics; Hamon owns intent and Overdrive owns engineering authority.

**Inputs.** Resolve the workdir and installed sibling bundle. Inspect the selected root, marker, saved evidence, active guardrail and writer locks. A legacy-only `.overdrive/` workspace remains usable until explicit migration.

## Procedure

1. From the selected project or Git worktree, run the helper from the bundle loaded by the harness:

   ```sh
   node "<installed-spin-workspace-setup>/scripts/workspace.mjs" migrate
   ```

2. The helper validates the existing tree and maps it into `.hamon/` layout 4 using the [shared path table](../../../overdrive/scripts/workspace-paths.json). Requirements move to `requirements/`; roadmaps, plans, milestone plans, milestones and tasks to `delivery/`; exchanges, assignments and workers to `coordination/`. Shared evidence stays in `evidence/`, policy in `config/`, active state and locks in `runtime/`, generated output in `review/`, and temporary inputs in `scratch/`. The marker is `.hamon/workspace.json` with schema version 4.
3. Active writer locks block migration. Release the active guardrail through its owning workflow before moving storage; retain the required policy. Do not delete locks, invent a release, or weaken enforcement to force migration. Both roots, a symlink root or a conflicting destination require an exact recovery report; never merge roots silently or delete another root.
4. The helper takes an exclusive `.hamon-migration.json` gate, stages the complete mapped copy, revalidates original bytes and locks, and publishes using a recoverable rename journal. Normal writers fail closed while this gate exists. If interrupted, rerun the **same command** to resume or obtain the exact recovery action. Do not remove the journal manually. A repeated completed migration is idempotent.
5. Keep the retained original under `.hamon/migrations/<migration-id>/original/` and its manifest at `.hamon/migrations/<migration-id>/manifest.json` until explicit cleanup is requested. The manifest records mappings, byte hashes, modes and unknown retained files. Preserve unknown files and report them. Source files, Git HEAD, index and refs are outside the migration write scope.
6. Verify the returned storage result and manifest. Immutable records, frozen HTML, SHA-256 proofs, terms and retry payloads keep their exact bytes. Boundary-aware path aliases let their historical `.overdrive/` references resolve against the new physical locations; new writes use the selected physical namespace. Never rewrite parsed historical JSON or free text to repair a proof. Missing or invalid authority remains unresolved; migration adds no approval, task reset or reinterpretation.
7. The helper attempts to rebuild `.hamon/review/index.html` as a best-effort audit operation. Report rendering warnings without invalidating a completed mechanical migration. Share the generated Review link only when refresh succeeded; otherwise link the returned canonical or frozen records. Report layout, selected root, manifest/backup paths, tracked generated paths, warnings and the next action with its owner, then stop.

## Verify

Check the returned layout version, mapped storage result and manifest. Inspect Overview warnings only when Review rendered successfully. An unavailable audit page does not require repair before continuing otherwise authorized work. No native harness enforcement is established by a successful filesystem migration; report only observations actually made.

## Stop

Stop at the migration report. Use `status` or Review to inspect the migrated workspace. If no workspace exists, recommend `init`. For conflicts, active guardrails, locks or interrupted publication, report the exact blocker and recovery owner before retrying. Use `migrate <task>` only for separately requested task adoption or reconciliation; an unreadable or missing proof remains unresolved.
