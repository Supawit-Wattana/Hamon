# Companion loader

Load companions when their stage is reached. Use the current harness’s skill catalog or invocation mechanism to locate the installed entry by name. Invoke it if supported. Otherwise, read the `SKILL.md` at the installed location advertised by the harness and read any resources it requires. For optional companions, use the package-local playbook if the skill or required tooling is unavailable. Follow the distinct rule below for required Floorplan. Bug Finding, Code Diagnosis, and Technical RCA have Overdrive-owned instructions even when an installed skill assists. All local links resolve relative to this package.

Choose the companion that fits the authorized operation. A companion can supply a method; Overdrive’s approved plan, gate rules, protected tests, and Git endpoint control whether an action may happen. Use a companion only for its selected technique. For optional companions, use the local playbook if the companion requires separate specs, plans, or review files, would reopen an already settled decision, change a verifier, start unattended work, or require a new external operation outside the plan. The local routes work without plugin installation, downloads, remote runners, or companion hooks.

## Required Floorplan in implementation

During [implementation](delivery.md#floorplan-in-implementation), find and invoke `floorplan:floorplan` or `floorplan`. If the harness exposes the installed file without an invocation tool, read its `SKILL.md` and follow its commands. Use the approved scope to run its map or blueprint workflow and verify the artifact. Follow implementation’s blocker path if this step is unavailable. This step requires an actual Floorplan artifact.

## Optional companions

| When | Installed skill to load if available | Package-local playbook |
|---|---|---|
| Trace requirements against code or logs | pstack `poteto-mode`, Investigation playbook | [Read-only Investigation](investigation.md#read-only-investigation) |
| Resolve human-owned decisions | Matt Pocock’s `grill-me`; use `grilling` if the harness exposes the underlying skill directly | [Grillme](grooming.md#grillme) |
| Isolate work when needed | `superpowers:using-git-worktrees` | [Task workspace and execution](delivery.md) |
| Implement with protected, test-first behavior | `superpowers:test-driven-development` | [Test-first implementation](delivery.md#test-first-implementation) |
| Optimize an approved metric | One of `autoresearch` (the Driveline measured experiment skill) or pstack `poteto-mode`, Hillclimb playbook | [Bounded experiment](experiments.md) |
| Find defects in the candidate | `superpowers:requesting-code-review` as an optional review method, when a designated independent reviewer or authorized delegate is available | [Bug Finding](investigation.md#bug-finding) |
| Diagnose a specific fault or regression | `superpowers:systematic-debugging` or pstack `poteto-mode`, Bug Fix, Runtime Forensics, or Trace Forensics playbook as applicable | [Code Diagnosis](investigation.md#code-diagnosis) |
| Explain a severe or recurring failure | Overdrive’s Technical RCA | [Technical RCA](investigation.md#technical-rca) |
| Verify a candidate | `superpowers:verification-before-completion` | [Quality gate and Git handoff](delivery.md#quality-gate-and-git-handoff) |

Overdrive handles grooming, planning, delivery, and Git handoff using the existing task record. During `groom`, include the required inline Mermaid diagram in the roadmap. Anthropic’s AI-native SDLC playbook informs what the record carries between stages.
