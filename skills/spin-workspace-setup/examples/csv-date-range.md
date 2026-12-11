# Gather context with an active CSV task

The workspace has a `README.md`, a specification at `docs/reports.md`, and a CSV task paused at Grind. You want to understand the workspace before deciding whether to resume.

```text
overdrive start with current workspace's context files
```

The agent resolves the workdir, checks the installed workspace layout version, and reads the existing workspace documents, roadmap, and task records. It reports the layout status, source links, confirmed constraints, and any unreadable files.

An example finding is “The reports spec says CSV export preserves the region filter and column order. The saved CSV task is paused at Grind while Priya confirms calendar-date precision. Next, Priya confirms the input precision if delivery is to continue.”

The context request ends at the summary and leaves task records and evidence intact. If you separately request `$overdrive init`, expect the readiness report before the document pass, plus a shared Review link when rendering succeeds or a nonblocking audit warning when it fails. [Gather context](../references/recipes/gather-context.md) · [Initialize](../references/recipes/initialize-workspace.md)
