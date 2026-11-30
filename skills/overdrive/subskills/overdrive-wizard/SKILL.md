---
name: overdrive-wizard
description: Use when setting up or checking Overdrive in Codex, Claude Code, Pi, oh-my-pi, Hermes Agent, or oh-my-hermes, including after changing worktrees, launch options, or execution profiles.
---

# Overdrive Wizard

Start with the process that will execute the edits. Skill loading, adapter registration, native enforcement, and the worktree policy each need their own evidence.

| Command | Scope |
| --- | --- |
| `$overdrive wizard [agent]` | Inspect the selected harness. If omitted, use the current harness when identifiable. Keep project and harness configuration read-only. |
| `$overdrive wizard setup <agent>` | Configure the named harness within the requested scope, then verify and report. |

Accept `codex`, `claude-code`, `pi`, `oh-my-pi` (or `omp`), `hermes` (Hermes Agent), and `oh-my-hermes`. Accept the corresponding display names. If the executor is unclear, report what can be inspected and ask the user to identify the target before changing configuration.

## Inspect the executing environment

1. Resolve the active Git worktree from the executor's working directory. Identify the harness, its launch options, and the effective profile if applicable. For oh-my-hermes, check the worker's executor and profile. Follow the row for the actual executor if a worker is delegated to another harness. For a container or remote backend, verify on that execution host.
2. Check that this harness can discover Overdrive or read the installed `SKILL.md` directly. Claude Code project skill discovery uses `.claude/skills`. Keep the bundled hook package in `.agents/skills/overdrive` and point Claude Code to its entry or link the complete package into its skill catalog when discovery is requested. Check Git, Node.js, Python 3, and the selected adapter files on the execution host. Report Floorplan availability as a delivery prerequisite using the harness's skill catalog or configured paths. [Companion loader](../../references/companions.md#required-floorplan-in-implementation)
3. Check the actual registration against the selected row in the [guardrail reference](../../references/guardrail-hook.md#register-in-your-harness). Observe trust or enablement in the executing harness when possible. For Codex, inspect `/hooks` in the target session and report pending trust as a user action. For Hermes, verify plugin enablement in the worker's effective profile. Treat a file on disk as registration evidence only.
4. Read the active worktree policy, covered paths, and task state with the existing status helper. Use the observed Floorplan and hook status values documented in the [status check](../../references/workflow-evidence.md#roadmap-review-and-approve). For example, when neither runtime observation is available, run this from the worktree root.

   ~~~sh
   node .agents/skills/overdrive/scripts/workflow.mjs status unknown unknown
   ~~~

   If checking a readable non-project installation, use its resolved helper path. The helper reports the supplied observations and does not probe the native harness.

## Set up the selected harness

1. Inspect first. Use the [project-local install instructions](https://github.com/Supawit-Wattana/hamon#install-in-one-project) if the package is missing and installation is in scope. Preserve local or differing installations and report conflicts.
2. Follow the selected adapter's [registration instructions](../../references/guardrail-hook.md#register-in-your-harness). Reuse an existing matching registration. Merge only the authorized hook entry into existing Codex or Claude Code settings, preserving unrelated entries. For a session launched with a Claude Code preset or Pi-family extension, use the documented runtime option. For Hermes, preserve existing profile files and plugin links and enable the plugin in the execution profile. Leave a conflicting entry in place until its owner resolves it. Route any interactive trust, restart, or reload step to the person who can perform it.
3. Repeat inspection after registration or reload. Keep active guardrail state, the standing worktree policy, gate evidence, source files, tests, and Git refs unchanged during harness setup.

## Verify and report

For read-only inspection, use any existing native results that match the adapter and execution setup. During setup, when an isolated native session is available, test the exact adapter with the harness's covered tool in a disposable Git repository with a required, idle guardrail policy. Verify that a covered edit is denied without changing its target and that an uncovered edit succeeds. Report the native result separately from what was observed about registration and trust in the target session. If native evidence is unavailable, report enforcement as unverified and give the exact verification step.

Report the harness and profile, worktree, skill availability, adapter registration and trust, policy mode, covered edit tools, and observed verification result. Give the next action and its owner. Stop after the report.
