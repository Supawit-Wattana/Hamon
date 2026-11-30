# Contributing to Hamon Overdrive

## Repository layout

| Path | Purpose |
| --- | --- |
| [install.py](install.py) | Installs, upgrades, and uninstalls the Overdrive package |
| [skills/overdrive/](skills/overdrive/SKILL.md) | Skill entry point, workflow references, subskills, review UI, and hook adapters |
| [skills/overdrive/tests/](skills/overdrive/tests/workflow.test.mjs) | Workflow and guardrail tests |
| [docs/](docs/usage-examples.md) | Usage examples and the README banner |
| [tests/](tests/test_installer.py) | Installer tests |

Keep the Overdrive directory self-contained so it can be copied into a project. Update the relevant reference when a command, approval step, or saved evidence format changes. [Workflow references](skills/overdrive/references/commands.md)

## Run the tests

Run these commands from the repository root with Git, Node.js, and Python 3 available.

~~~sh
python3 -B -m unittest discover -s tests -p 'test_*.py'
python3 -B -m unittest discover -s skills/overdrive/tests -p 'test_*.py'
node --test tests/harness_compatibility.test.mjs skills/overdrive/tests/*.test.mjs skills/overdrive/subskills/*/tests/*.test.mjs
~~~

For reviewer-facing changes, open the generated Hamon Overdrive Review page and check the affected interactions. For appearance changes, preview desktop and narrow layouts in Light and Dark, and check that System default follows the system appearance. Use workflow scenarios to cover changes to approval, resume, migration, and handoff behavior. [Review workspace](skills/overdrive/references/workspace-review.md) · [Workflow tests](skills/overdrive/tests/workflow.test.mjs)

The offline browser check runs on a generated review page in Chromium. To run it locally, set `OVERDRIVE_PLAYWRIGHT_PATH` to the module directory of a Playwright installation with Chromium, then run `node --test tests/review-browser.test.mjs`. [Browser test](tests/review-browser.test.mjs)

To evaluate recurrence reporting in an agent, start in a disposable workspace with one saved task finding and its original evidence. In a fresh session, resume a second task paused on the same symptom after a distinct attempt. Check that the agent links both occurrences, names the next action and owner, and records the acknowledgment. In another fresh session, resume from the same evidence and check that the prior alert is reused. [Recurrence procedure](skills/overdrive/references/investigation.md#recurring-issues-and-rework) · [Executable recurrence scenarios](skills/overdrive/tests/recurrence.test.mjs)

## Harness compatibility checks

The smoke suite installs Overdrive into a temporary Git project, checks the packaged skill and subskills, then submits a synthetic covered edit to each installed adapter. Every replay must deny the edit before approval and permit the same edit after approval. The suite runs offline with Git, Python 3, and Node.js 24 or later. [Smoke suite](tests/harness_compatibility.test.mjs)

| Harness | Verification beyond adapter replay |
| --- | --- |
| Codex | CI checks that the app-server discovers Overdrive and lists the project hook with trust pending. Native enforcement remains unverified. |
| Claude Code | CI checks skill discovery through the stdio SDK and runs the registered hook with the built-in `Write` tool against a loopback model fixture. |
| Pi | CI checks native `.pi/skills` discovery and runs the guardrail through Pi's real local `write` and `edit` tools. |
| oh-my-pi | CI checks the native project skill catalogue and runs the extension through the SDK's built-in `write` tool. |
| Hermes Agent | Optional native tests discover skills in a trusted fixture and run the enabled plugin through real local file tools. |
| oh-my-hermes | Replay exercises the shared Hermes plugin. Native orchestrator routing, skill discovery, and worker enforcement remain unverified. |

To repeat the native checks locally, set `OVERDRIVE_CODEX_BIN` or `OVERDRIVE_CLAUDE_BIN` to the CLI executable path, and set `OVERDRIVE_PI_PACKAGE` to the installed Pi 0.84.4 package directory, including its dependencies. For Claude Code, also set `OVERDRIVE_CLAUDE_NATIVE_WRITE=1` where test processes can bind a loopback port. The model fixture uses an isolated config and synthetic responses. CI uses Codex 0.164.0 and Claude Code 2.1.308. [CI workflow](.github/workflows/compatibility.yml)

For oh-my-pi, set `OVERDRIVE_OMP_PACKAGE` to the installed oh-my-pi 19.3.0 package directory and `OVERDRIVE_BUN_BIN` to the Bun 1.4.4 executable. For Hermes, set `OVERDRIVE_HERMES_PYTHON` to a Hermes interpreter for skill discovery and run the Python suite with that interpreter for native enforcement. Make the Hermes source available on `PYTHONPATH` if that interpreter needs it. The suites report skips when the corresponding runtimes are unavailable. [Native Hermes tests](skills/overdrive/tests/test_hermes_guardrail.py)

The native CI job supplies Floorplan 0.11.0 and builds a map in a disposable repository. To repeat locally, set `OVERDRIVE_FLOORPLAN_SKILL` to an installed skill directory with `SKILL.md` and `scripts/`, then run `node --test tests/harness_compatibility.test.mjs`. With the corresponding native checks enabled, Codex, Claude Code, Pi, oh-my-pi, and Hermes Agent also verify that they can find the supplied skill. The offline job reports Floorplan as unverified because its test environment has no companion. [Floorplan setup](skills/overdrive/references/companions.md#required-floorplan-in-implementation)

## Report a bug

Include the Hamon commit or tag, the agent harness and version, and the smallest sequence that reproduces the issue. Describe the expected and observed behavior. Use synthetic fixtures or sanitized logs when sharing a roadmap, review artifact, or guardrail result.

## Submit a change

Open a pull request with the reason for the change, the affected behavior, and the verification you ran. Include a regression case for a bug fix when the existing tests would miss it. List any native harness checks that were skipped and include a screenshot or sample artifact when changing a viewer. [License](LICENSE)
