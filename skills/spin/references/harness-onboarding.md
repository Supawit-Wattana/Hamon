# Onboard specialist coordination

The installer ships the full sibling bundle for all six supported harnesses. Onboard only the intended execution host, active profile and worktree. Use `$spin wizard setup --agent <name>` or the equal Hamon/Overdrive aliases. Setup configures mechanics; delivery, dispatch, probe, model changes and cloud-context authority retain their existing boundaries. Reuse existing explicit authorization rather than asking again for the same action.

1. **Install/check.** Use the existing installer with `--agent` and the intended project/account destination. Preserve custom installs, unrelated native configuration and historical evidence. Skill installation does not create workers or prove active loading.
2. **Inspect.** Run `<overdrive>/scripts/wizard-agents.mjs inspect --agent NAME`, retaining selected `--profile`/`--config-dir`. Inspect live tools, roles, model route, skill discovery, trust and worker hooks separately from candidate files on disk.
3. **Map.** Reuse suitable existing native workers; one worker may support several Hamon roles. Record each logical role or an explicit unsupported disposition. Identify Pi's actual extension/CLI backend. The returned `adapter` gives harness-specific skill/context/permission/lifecycle/isolation/result instructions and upstream source.
4. **Preview/apply.** Save the role mapping in project scratch, inspect the concrete project binding and apply its exact current preview. This writes only `.hamon/coordination/workers/<harness>-<scope>.mapping.json`; it does not create native agents, change models, grant permissions, install an extension, opt in or dispatch. Native definition changes, if needed, use the selected recipe and an exact preview under existing owner authority.

```sh
node "<overdrive>/scripts/wizard-agents.mjs" preview --agent NAME --mapping .hamon/scratch/workers.json
node "<overdrive>/scripts/wizard-agents.mjs" apply --agent NAME --mapping .hamon/scratch/workers.json --confirmed PREVIEW
```

Use the same scope flags for both calls. Input changes and concurrent mapping changes invalidate the token. Matching mappings are reused. Publication is first-write-only and never overwrites existing bytes; malformed, foreign or changed mappings require explicit reconciliation while preserving the original record. The separate schema-1 `enable --confirmed SCOPE` opt-in binding remains compatible and does not authorize dispatch.

5. **Verify.** After required reload/trust, inspect the actual target session. When authorized, perform a bounded read-only native probe and inspect the matching executor/profile/worktree, instruction loading and result. Verify write guardrail coverage separately. Report installed, configured, available and verified independently. Synthetic fixtures establish contract/packaging compatibility, not native success.
6. **Use/recover.** Prepare [shared assignments](delegation.md) within the current command authority. Reinspect after route, profile, worker definition, backend, bundle or worktree changes. A missing capability affects the relevant assignment or required gate; other authorized work continues. Keep configured and observed models separate.

## Execution evidence

Mappings describe configuration. [Controlled execution](delegation-contracts.md) binds a selected mapping to an explicitly trusted collector, current definition/instruction proofs, actual child identity and measured permissions/hooks. Collector registration uses the existing scoped setup authority and keeps its private key outside the worker workspace. Record unsupported or unknown dimensions rather than promoting a parent-session probe to child verification. Each new worker/route/definition/bundle context needs applicable fresh evidence; native model/configuration changes keep their existing boundaries.

## Mapping input

```json
{
  "schemaVersion": 1,
  "backend": {"tool": "<observed native tool>", "implementation": "<native version or selected Pi backend>"},
  "workers": {
    "explorer": {"worker": "<existing native worker>", "skills": ["hamon-discover"], "context": "fresh"},
    "researcher": {"worker": "<existing native worker>", "skills": ["overdrive-grind"], "context": "fresh"},
    "author": {"worker": "<existing native worker>", "skills": ["overdrive-plan"], "context": "fresh"},
    "implementer": {"worker": "<existing native worker>", "skills": ["overdrive-implement"], "context": "fresh"},
    "reviewer": {"worker": "<existing native worker>", "skills": ["overdrive-review"], "context": "fresh"},
    "verifier": {"status": "unsupported", "reason": "<observed missing check execution capability>"}
  },
  "operations": {"worker": "coordinator"}
}
```

Replace placeholders with actual inspected values. Role skills are defaults; prepare each assignment with its actual owning domain instructions. Context is `fresh`, `inherit` or `native-resume`, selected only when supported. Mapping data cannot assert native availability or verification.

## Harness differences

| Harness | Native mapping and required observation |
|---|---|
| Codex | Native subagent tool and effective custom agent; inherited skill catalog can be narrowed. Read required instructions explicitly and verify worker tool/hook coverage. |
| Claude Code | Effective Agent definition; `skills` preloads content, while a `context: fork` skill is an isolated task. Verify effective tools, required instruction loading and worker hooks. |
| Pi | Selected delegation extension or CLI determines profiles, skill inheritance, context and lifecycle. No assumed universal Pi subagent schema. |
| oh-my-pi | Native task agent; `skills` filters the catalog, `autoloadSkills` injects instructions and can resolve outside that filter. Verify intended skill content, native task policy, tool/MCP scope and active model-role resolution. |
| Hermes | Inspect actual delegate_task children and execution profile. A persistent profile is not an observed child; own terminal is not file isolation. |
| oh-my-hermes | Check Board/dispatcher/assignee readiness and the actual executor. Apply that executor's adapter and verify its profile, worktree and hooks. |

Use [Wizard recipes](../../spin-wizard/SKILL.md#harness-recipes) for native setup/trust/removal and [worker model settings](../../spin-wizard/references/worker-models.md) for approved routing changes. The executable descriptor is reported by Wizard inspection; it describes integration, not live capability.

## Upgrade and removal

Inspect/check the installed bundle before upgrades; preserve local changes and decline conflicting replacements. Reinspect mappings after an adapter version change and publish a fresh mapping only after reviewing changed semantics. Before removal stop/reconcile active assignments, retain results and cancellation evidence, and follow the executing harness's hook-removal procedure. Remove only confirmed native registrations/links for that bundle. Project mapping and opt-in records are historical until explicitly reconciled; do not delete task/evidence history or infer acceptance during migration.
