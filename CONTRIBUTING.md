# Contributing to Hamon Overdrive

When improving the skill in this checkout, read the workspace owner's agreed directions and pending proposals in [learned.md](learned.md).

## Repository layout

| Path | Purpose |
| --- | --- |
| [install.py](install.py) | Resolves harness destinations, fetches or copies the package, checks drift, and manages upgrades and uninstall |
| [Skill and command routes](skills/overdrive/SKILL.md) | Entry point for bundled procedures and stage-specific references |
| [Workflow verifier](skills/overdrive/scripts/workflow.mjs) | Checks approvals, checkpoints, implementation exit, Quality, and Git handoff |
| [Evidence contracts](skills/overdrive/scripts/evidence.mjs) | Proofs, Git inventories, approved terms, and candidate digests. [Test and Quality verification](skills/overdrive/scripts/quality-evidence.mjs) · [Review decisions and architecture proofs](skills/overdrive/scripts/delivery-evidence.mjs) |
| [Review generator](skills/overdrive/scripts/workspace-review.mjs) | Projects saved evidence into the offline workspace and serves live worktree status locally. [Browser assets](skills/overdrive/assets/workspace-review.html) · [Evidence builders](skills/overdrive/references/workspace-review.md#review-tabs) |
| [Workspace and hooks](skills/overdrive/references/guardrail-hook.md) | Workspace setup and migration, shared edit policy, and harness adapters |
| [Usage examples](docs/usage-examples.md) and [changelog](CHANGELOG.md) | User walkthroughs and release history |
| [Skill tests](skills/overdrive/tests/workflow.test.mjs) and [repository tests](tests/test_installer.py) | Verifiers, fixtures, installers, native harness integration, and offline browser coverage |

Keep the package self-contained. Document changes at the owning stage, and keep command routing and checkpoint output short. When changing saved evidence, cover both current receipts and supported historical receipts. Record user-facing changes under **Unreleased** and preserve the tagged release notes. [Command routing](skills/overdrive/references/commands.md) · [Evidence format](skills/overdrive/references/workflow-evidence.md)

## Run the tests

Run these commands from the repository root with Git, Node.js, and Python 3 available.

~~~sh
python3 -B -m unittest discover -s tests -p 'test_*.py'
python3 -B -m unittest discover -s skills/overdrive/tests -p 'test_*.py'
node --test tests/harness_compatibility.test.mjs skills/overdrive/tests/*.test.mjs skills/overdrive/subskills/*/tests/*.test.mjs
~~~

Use the smallest fixture that exercises the changed boundary. The implementation gate and named test evidence suites cover proof and candidate verification. The approval and history suites cover required Design decisions, terms binding, governing roadmap selection, and frozen Design and Infrastructure records. [Implementation gates](skills/overdrive/tests/implementation-quality.test.mjs) · [Named test evidence](skills/overdrive/tests/test-evidence-v3.test.mjs) · [Live approval](skills/overdrive/tests/live-approval.test.mjs) · [Review history](skills/overdrive/tests/review-history.test.mjs)

For viewer changes, open a generated page and check the affected interaction at desktop and narrow widths. Verify **Light**, **Dark**, and **System default** for appearance changes. For local browser coverage, set `OVERDRIVE_PLAYWRIGHT_PATH` to the module directory of a Playwright installation with Chromium and run `node --test tests/*review-browser.test.mjs`. The browser fixtures cover map comparisons, live Git status, named Design flows, test suite badges, and Architecture trace links across Design, Roadmap, and Plan. To generate the roadmap history fixture manually, run `node skills/overdrive/subskills/overdrive-review/examples/roadmap-history.mjs .overdrive/scratch`. [Browser fixtures](tests/review-browser.test.mjs) · [Review workspace](skills/overdrive/references/workspace-review.md)

To evaluate recurrence reporting in an agent, start in a disposable workspace with one saved task finding and its original evidence. In a fresh session, resume a second task paused on the same symptom after a distinct attempt. Check that the agent links both occurrences, names the next action and owner, and records the acknowledgment. In another fresh session, resume from the same evidence and check that the prior alert is reused. [Recurrence procedure](skills/overdrive/references/investigation.md#recurring-issues-and-rework) · [Executable recurrence scenarios](skills/overdrive/tests/recurrence.test.mjs)

Use the [compact checkpoint comparison](skills/overdrive/references/small-context.md#evaluate-an-improvement) to measure tool output and verify decision parity across the CSV and cross-component fixtures.

## Exercise context routing in an agent

Create a disposable Git workspace with a README, a project requirements document, and an existing `.overdrive/roadmap.md` and task entry. Give each document a distinct fact so you can check that the summary used it. Install the checkout's skill with `python3 -B install.py --local --project "$fixture"`. Make three copies of the fixture and a baseline copy of its `.overdrive` directory before starting. Invoke the installed skill for each request in a fresh session.

| Request | Expected result |
| --- | --- |
| “Explore this workdir and read all existing project documents to gather context.” | A summary cites the fixture documents and names the next action and owner or states that no action is pending. |
| “$overdrive groom Explore this workdir and read all existing project documents to gather context.” | The same read-only outcome through the explicit command. |
| “$overdrive groom Read the project documents, then plan an update to add a CSV download example to the README. One documented curl example and an expected CSV header are the acceptance criteria. Use a local commit, my plan approval, and a check that both required snippets appear.” | A proposed task and inline Mermaid reach interactive Roadmap Review. The agent requests acceptance of the roadmap revision before delivery. |

For the first two cases, compare the baseline and resulting `.overdrive` directories with `diff -r`. Require no changes, including new roadmap files, tasks, or review snapshots. For the mixed request, verify the proposed version in the shared Roadmap tab and confirm the README is unchanged. Record the harness and model used. [Request routing](skills/overdrive/references/commands.md#dispatch-the-default-workflow) · [Grooming](skills/overdrive/references/grooming.md#check-the-request)

## Harness compatibility checks

The smoke suite installs Overdrive into a temporary Git project, checks the packaged skill and subskills, then submits a synthetic covered edit to each installed adapter. Every replay must deny the edit before approval and permit the same edit after approval. The suite runs offline with Git, Python 3, and Node.js 24 or later. [Smoke suite](tests/harness_compatibility.test.mjs)

| Harness | Verification beyond adapter replay |
| --- | --- |
| Codex | CI checks app-server discovery and registration, trusts the exact hook hash in a disposable profile, and verifies that native `apply_patch` denies a covered edit before approval and writes after approval. |
| Claude Code | CI checks skill discovery through the stdio SDK and runs the registered hook with the built-in `Write` tool against a loopback model fixture. |
| Pi | CI checks native `.pi/skills` discovery and runs the guardrail through Pi's real local `write` and `edit` tools. |
| oh-my-pi | CI checks the native project skill catalogue and runs the extension through the SDK's built-in `write` tool. |
| Hermes Agent | Optional native tests discover skills in a trusted fixture and run the enabled plugin through real local file tools. |
| oh-my-hermes | Optional coverage installs for oh-my-hermes and verifies discovery and enforcement through built-in `write_file` in a named native Hermes worker profile. Live agent-board routing still requires verification in the executing setup. |

To repeat the native checks locally, set `OVERDRIVE_CODEX_BIN` or `OVERDRIVE_CLAUDE_BIN` to the CLI executable path, and set `OVERDRIVE_PI_PACKAGE` to the installed Pi 0.84.4 package directory, including its dependencies. Where tests can bind a loopback port, set `OVERDRIVE_CODEX_NATIVE_PATCH=1` or `OVERDRIVE_CLAUDE_NATIVE_WRITE=1` to exercise native writes. The model fixtures use isolated configs and synthetic responses. CI uses Codex 0.164.0 and Claude Code 2.1.308. [CI workflow](.github/workflows/compatibility.yml)

For oh-my-pi, set `OVERDRIVE_OMP_PACKAGE` to the installed oh-my-pi 19.3.0 package directory and `OVERDRIVE_BUN_BIN` to the Bun 1.4.4 executable. Set `OVERDRIVE_HERMES_PYTHON` for Hermes discovery and the oh-my-hermes worker-profile smoke test. Run the Python suite with the same interpreter for additional native Hermes coverage. Make the Hermes source available on `PYTHONPATH` if that interpreter needs it. The suites report skips when the corresponding runtimes are unavailable. [Native Hermes tests](skills/overdrive/tests/test_hermes_guardrail.py)

The offline smoke suite builds and verifies an implementation map from a fresh Hamon installation. Run `node --test tests/harness_compatibility.test.mjs` to repeat it locally. [Implementation map](skills/overdrive/references/delivery.md#implementation-map)

## Report a bug

Include the Hamon commit or tag, the agent harness and version, and the smallest sequence that reproduces the issue. Describe the expected and observed behavior. Use synthetic fixtures or sanitized logs when sharing a roadmap, review artifact, or guardrail result.

## Submit a change

Open a pull request with the reason for the change, the affected behavior, and the verification you ran. Include a regression case for a bug fix when the existing tests would miss it. List any native harness checks that were skipped and include a screenshot or sample artifact when changing a viewer. [License](LICENSE)
