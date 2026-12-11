# Your Hamon workspaces

This page records your local setup. Use the [user guide](user-guide.md) for the workflow and the [installation reference](installation.md) for other destinations or harnesses.

## Where things belong

| Folder | Use it for |
|---|---|
| `hamon` | Skill source, reusable test definitions, documentation and repository history. |
| `hamon-workbench` | All skillset test runs, trial projects, demos, installations, caches, logs, screenshots and recordings. |

Your folders are:

```text
/Users/supawitwattanapairotrat/Desktop/Work/github/supawit-wattana/hamon
/Users/supawitwattanapairotrat/Desktop/Work/github/supawit-wattana/hamon-workbench
```

Open `hamon` when asking the agent to edit the skillset or its documentation. Run all tests from `hamon-workbench`, including tests of a linked source worktree. Reusable test code stays in the source repository; test output stays in the workbench. [Development instructions](../AGENTS.md)

## Install or check this local checkout

Run these in a **terminal**, from the workbench:

```sh
cd /Users/supawitwattanapairotrat/Desktop/Work/github/supawit-wattana/hamon-workbench
python3 -B ../hamon/install.py --local --agent codex --project . --check
```

If no bundle is installed, install it:

```sh
python3 -B ../hamon/install.py --local --agent codex --project .
```

To update an existing managed bundle from this source, use:

```sh
python3 -B ../hamon/install.py --local --agent codex --project . --upgrade
```

The upgrade keeps a rollback backup. If the installer reports local changes, inspect them before replacing anything. Reload the agent's skill catalog after an install or update. Updating the bundle and migrating saved workspace records are separate operations.

Installing or initializing does not enable required edit hooks. Keep any existing workbench policy and active state intact; choose adapter setup or required enforcement explicitly through `$spin wizard setup --agent codex`. Configuration, session loading/trust and observed interception are separate results. [Guardrails](user-guide.md#guardrails-and-project-settings)

## Start a trial session

Open an agent session in the workbench and send these **agent messages**, one at a time:

```text
$spin init
```

```text
$spin wizard doctor
```

For an existing workspace that needs migration, ask `$spin migrate`. Spin moves legacy `.overdrive/` records to `.hamon/` layout 4, retains their bytes and approval meaning through path aliases, and reports its retained original and manifest under `.hamon/migrations/`. Release active guardrail state through the owning workflow first. If interrupted, repeat the same migration command; do not remove `.hamon-migration.json`. Keep existing workbench demonstrations and historical evidence at their recorded paths unless their migration is explicitly requested. [Storage migration](../skills/spin-migrate/references/recipes/upgrade-workspace.md)

Use `$spin review serve` to open the current local review. Use the URL the agent prints; the port can change between sessions. `$spin review refresh` returns the standalone snapshot path: `.hamon/review/index.html` for layout 4, or `.overdrive/review/index.html` while compatible legacy-only storage remains selected.

## What the demo represents

The populated Hamon Review demo uses synthetic reporting examples to show milestones, tasks, requirements, decisions and exchanges. It is useful for trying the interface. Its approvals, progress and test results are sample data; they do not record your manual acceptance of a real delivery.

For a new trial, ask the agent to use its own workbench scenario and keep the existing demo and saved evidence intact.

Use a neutral scenario folder such as `hamon-workbench/test-runs/<scenario>/` for isolated repository copies and temporary projects. Keep `TMPDIR`, `TMP`, `TEMP`, caches and results under the workbench. Avoid nesting temporary project roots inside `.hamon/` or `.overdrive/`; legacy fixture path resolution can otherwise select the outer metadata root. See the [contributor checks](../CONTRIBUTING.md#run-the-tests).
