# Multi-agent execution qualification

Controlled delegation uses the [durable assignment contract](../skills/spin/references/delegation-contracts.md). Configuration, a valid packet, native execution and canonical incorporation establish different facts. Keep direct coordinator execution available when an optional native route lacks essential capabilities.

## Run and retain evidence

Run tests and native probes from an isolated repository copy under `hamon-workbench`, with `TMPDIR`, `TMP` and `TEMP` there. Each native adapter uses a fresh workspace/profile and a localhost model fixture, without inherited provider credentials. It retains raw provider requests, native callbacks/transcripts, definition and instruction proofs, and normalized receipts. The fixture chooses model responses; the actual harness performs child dispatch, tools and lifecycle mechanics. These probes do not assess model comprehension or compliance.

From that workbench repository copy:

```sh
node tests/qualify-native-children.mjs /absolute/workbench/fresh-output /absolute/workbench/native-config.json
node tests/native-child-qualification.mjs /absolute/workbench/fresh-output/manifest.json
```

`native-config.json` has optional harness-keyed adapter options: `codex.codexBin`, `claude-code.claudeBin`, `pi.{piBin,piPackage}`, `oh-my-pi.{ompPackage,bunBin}`, `hermes.{hermesRoot,hermesPython,hermesBinary}` and `oh-my-hermes.{hermesRoot,hermesPython,hermesBinary,omhRoot}`. Missing runtimes remain explicit. The runner never installs dependencies or changes a global profile. Install pinned optional dependencies within the workbench first.

`versions` pins expected versions for available reports. `requiredObserved` maps harnesses to the exact dimensions promised by a CI smoke check. Missing, fixture or unverified evidence fails a declared requirement. The runner exits 1 for failed adapters, 3 for unmet declared observations, and 2 when `--require-qualified` requests full qualification but the matrix is incomplete. Without that flag, an honest incomplete matrix can return 0; inspect `releaseQualified` before claiming release coverage. Raw evidence stays local to the workbench; CI has no artifact upload.

## Coverage and release gate

All six harnesses report launch, identity, instructions, permissions, writeFence, result, terminal, mismatch, cancellation, lateResult and recovery. Every observed dimension requires hashed retained native evidence. Reports and their trusted adapters establish provenance, not immunity to a dishonest operator. Synthetic parser tests and deliberately altered/replayed inputs stay `fixture`, even when based on a real native capture. Missing/interrupted/unsupported/unverified dimensions remain in the denominator.

Full read qualification requires every dimension except writeFence to be observed-native; write qualification also requires writeFence. A read-only smoke cannot qualify a shared writer. Full qualification is exact to the tested version, backend, selected definitions, worktree, route and configuration. A worker must still satisfy the prepared assignment's actual instruction manifest and production capability admission. No native observation grants human acceptance or advances a domain stage.

The development run on 2026-12-11 observed 35 of 66 dimensions across all six harnesses; no harness met the full gate:

| Harness / pin | Backend | Native dimensions | Prepared read admission | Remaining limits |
|---|---|---:|---|---|
| Codex 0.164.0 | spawn / wait / close | 6/11 | Yes | Live cancellation and restart recovery unmeasured; mismatch/late-result checks are fixtures. |
| Claude Code 2.1.308 | Agent | 6/11 | Yes | Same; completed stop requires both child stop and host completion notification. |
| Pi 0.84.4 | Official example subagent extension | 5/11 | No | Separate process/session observed; no supported production child actor. |
| oh-my-pi 19.3.0 | Native task | 5/11 | Yes | Completed task leaves actor available; no confirmed stop/drain. Exact instructions were explicitly injected into the selected worker definition; catalog/autoload inheritance is unqualified. |
| Hermes 0.21.4 | delegate_task | 7/11 | Yes | Native cancellation measured separately; restart recovery unmeasured. |
| oh-my-hermes 5.0.5 | hermes-child dispatch wrapper | 6/11 | No | Default file toolset permits writes; read-only admission unqualified. Native cancellation/cleanup observed. |

No shared-writer native fence was qualified. Pi/OMP rejected unavailable write tools in read scenarios; that does not measure delegated-owner guard denial. Hermes and OMH cancellation probes used separate independently challenged children. A late-result replay rejected by the coordinator does not show native cancellation or drain. Every backend's restart recovery remains unverified.

Runtime pins include Hermes checkout `f6d0e0c20d9a4be5e13c21807344b731ecebaf86`, OMH checkout `505a4fd43bd0e6cf029dff3673fda6eb930a319b`, and Bun 1.4.4 for OMP. Relevant upstream references: [Codex hook schema](https://github.com/openai/codex/blob/rust-v0.164.0/codex-rs/hooks/src/events/pre_tool_use.rs), [Claude hooks](https://code.claude.com/docs/en/hooks), [Pi example](https://github.com/earendil-works/pi/tree/v0.84.4/packages/coding-agent/examples/extensions/subagent), [OMP task implementation](https://github.com/can1357/oh-my-pi/tree/v19.3.0/packages/coding-agent/src/task), [Hermes delegation](https://hermesagent.com/docs/user-guide/features/delegation), [OMH source](https://github.com/rlaope/oh-my-hermes/tree/505a4fd43bd0e6cf029dff3673fda6eb930a319b).

## Behavioral evidence

Use the separate [execution protocol](../tests/multi-agent-evaluation.md) for duplicate dispatch, instruction drift, stale incorporation, lost findings, cancellation and recovery. Fresh agent actions on contract fixtures are observed behavioral evidence; seeded native receipts remain synthetic. Preserve frozen bundle digests, repetitions, actual command outputs, independent scores and unknown measurements. Native mechanics and behavioral results cannot substitute for each other. No measured model improvement is claimed.

The standalone matrix inspector checks retained files and reports observed claims with `trust: "unverified-report"`. Imported rows cannot qualify a harness, a release, or a declared smoke observation. The fixed-adapter runner supplies its own in-memory execution bindings. Each binding covers the exact serialized report, run ID, harness, backend, action, expected runtime pin, configuration digest and adapter source digest. A matching pin is required for every qualifying row. Keep the runner summary with the original captures for audit. Reopening a manifest performs format inspection only.
