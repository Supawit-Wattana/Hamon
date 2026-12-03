# Wrap up a session

Use `$overdrive wrap-up [task]` at a meaningful pause or handoff. Resolve the task from the checkpoint when available. When there is no task record, use the session's verified workspace evidence. Report the saved blocker, next action, and owner from the task record.

1. Identify a lesson another task can reuse. Capture a successful approach, a failed approach and its replacement, or a version-specific constraint. Describe when it applies and what the next agent should do. Keep open questions, progress, and task decisions in their owning records.
2. Pick a short, stable scope such as `csv-export`. Verify the evidence and preview the lesson. Report what will be added or reused. Skip session details with no reusable lesson.
3. With `--save` or explicit authorization to save, persist the lesson in `.overdrive/learnings.md`. Report the entry and evidence link. Wrap-up leaves approval and completion decisions to their owning stages.

## Preview and save

Run from the target Git worktree. Use the installed `workflow.mjs proof` to obtain `evidence` for a durable project file. Supply a JSON request from a local file or use `-` for standard input to keep the preview read-only.

~~~json
{
  "scope": "csv-export",
  "when": "Reviewing an inclusive UTC date range",
  "action": "Check both boundary dates against the report date parser contract.",
  "task": "REPORT-CSV-A3AAACA5B556",
  "evidence": {
    "path": ".overdrive/evidence/REPORT-CSV/boundaries.txt",
    "sha256": "<digest from workflow.mjs proof>"
  }
}
~~~

Use the actual task ID and evidence path. Omit `task` if the learning has no task. Keep sensitive details in their original evidence.

~~~sh
helper="<installed-overdrive>/scripts/learnings.mjs"
node "$helper" preview .overdrive/scratch/lesson.json
node "$helper" save .overdrive/scratch/lesson.json
~~~

For the same scope, applicability condition, and action, preview and save reuse a still-verified entry. When the saved proof is stale, preview reports the refresh and save replaces the proof under the same ID using the new verified evidence. The file preserves surrounding notes and uses a short SHA-256 suffix in each generated entry ID.

## Reuse a lesson

On `groom` or `resume`, start with the current request or checkpoint, then query a relevant scope when it can inform the next decision.

~~~sh
node "<installed-overdrive>/scripts/learnings.mjs" find csv-export
~~~

The helper returns up to three verified matches and a count of entries with unavailable or changed evidence. Check that the lesson still applies to the current code or tool version. Use the accepted roadmap and approved plan for delivery decisions. Retire superseded entries during authorized maintenance, then save updated lessons with current evidence.

Use the [recurrence procedure](investigation.md#recurring-issues-and-rework) when independent occurrences establish a repeated problem. Take a proposed change to Overdrive through a [regression scenario and bounded experiment](small-context.md#evaluate-an-improvement). For Hamon development, put workspace-owner directions in the source checkout's root `learned.md`.
