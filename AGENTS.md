# Hamon source repository

## Testing location

The primary Hamon workspace is the skillset source repository only. Keep skill source, reusable test definitions, documentation, and repository history there.

All test execution must take place in `/Users/supawitwattanapairotrat/Desktop/Work/github/supawit-wattana/hamon-workbench`. This includes automated tests, CLI and integration scenarios, behavioral evaluations, browser/manual testing, demos, and local trial applications. The same boundary applies to linked Hamon source worktrees. Use the workbench's installed bundle or an isolated repository copy under the workbench when a suite requires a repository root.

Keep test fixtures, temporary directories, caches, logs, screenshots, recordings, and other test outputs under the workbench. Set `TMPDIR`, `TMP`, and `TEMP` to a scenario directory there as applicable. Edit reusable tests in the source repository, then execute them from the workbench. Source inspection and repository review may remain read-only in the source checkout. Preserve existing development approvals and historical evidence at their recorded paths.

<!-- CODEGRAPH_START -->
## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->
