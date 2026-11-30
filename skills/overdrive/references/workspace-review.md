# Hamon Overdrive Review

Open `.overdrive/review/index.html` from the active workdir. This offline page contains Overview, Roadmap, Design, Architecture, and Infrastructure as Code. Share this path for every Overdrive walkthrough. Use the tab and revision label to identify what the human is reviewing. A link can include `#roadmap` or `#architecture` followed by `?revision=` and the URL-encoded workspace-relative path of the frozen snapshot.

## Theme

The **Theme** selector is in the header beside the Hamon Overdrive wordmark. **System default** is selected on first open and follows changes to your device’s appearance. Choose **Light** or **Dark** to set a fixed theme. Your browser remembers the choice across reloads when local storage is available. Select **System default** to clear the override.

## Review tabs

- **Overview** shows the task identified by the active guardrail or the accepted roadmap, revisions or candidates awaiting review, and open decisions and issues visible in the loaded evidence.
- **Roadmap and Architecture** load the frozen artifacts under `.overdrive/evidence/roadmap-review/` and `.overdrive/evidence/architecture-review/`. Their builders update the shared page automatically. Older snapshots saved at those paths are also included. Keep proof references on the frozen artifacts. Use the workflow receipt and the existing verification procedures to apply the gates.
- **Design** reads saved frontend and backend review evidence. See [design snapshots](#design-snapshots).
- **Infrastructure as Code** accepts a local Terraform state export, plan export, or parsed IaC AST. Resource context uses state, then plan, then AST. The plan provides proposed actions. Review imported snapshots and compare them within the browser session. The page does not run Terraform or send the imported files to a server.

## Refresh the review page

Run the refresh helper from the active workdir after recording new structured approval, design, Quality, or handoff evidence, or when rebuilding the page in an existing workspace. The standard checks path is `.overdrive/evidence/workflow/<receipt-name>-checks.json` beside `<receipt-name>.json`. The handoff receipt in the same directory links the exact workflow and checks paths. Standalone [reviews](../subskills/overdrive-review/SKILL.md) use the existing page and report missing or stale evidence in chat.

```shell
node .agents/skills/overdrive/scripts/workspace-review.mjs
```

Resolve the helper in the installed Overdrive package for your harness. Keep `.overdrive/review/` out of Git. Publish or archive the independent evidence according to the workspace's existing rules. Share only a sanitized review page if the recorded evidence contains sensitive text.

## Design snapshots

When a task needs design review, save a new `.overdrive/evidence/design-review/<task-id>/<revision>.json` with `title`, `summary`, and `sourceProof` from the [proof helper](workflow-evidence.md#roadmap-review-and-approve). Point optional `roadmapArtifact` at the frozen roadmap artifact to display its declared rules. Add `frontend` and/or `backend` objects with `nodes` and optional `decisions`. Each node has `id`, `name`, `summary`, and an array of acceptance `checks`. Frontend nodes add a `preview` with `message` and `action`. Backend nodes add a `contract` mapping field names to plain text. Each open decision has `question`, `owner`, and optional `rationale`. Use a distinct revision for each proposed change so the Design tab can compare it with earlier versions.
