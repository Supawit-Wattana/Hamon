# Contributing to Hamon

## Repository layout

| Path | Purpose |
| --- | --- |
| [install.py](install.py) | Installs the Overdrive package from a checkout or Git source |
| [skills/overdrive/](skills/overdrive/SKILL.md) | Skill entry point, workflow references, subskills, review viewers, and hook adapters |
| [skills/overdrive/tests/](skills/overdrive/tests/workflow.test.mjs) | Workflow and guardrail tests |
| [tests/](tests/test_installer.py) | Installer tests |

Keep the Overdrive directory self-contained so it can be copied into a project. Update the relevant reference when a command, approval step, or saved evidence format changes. [Workflow references](skills/overdrive/references/commands.md)

## Run the tests

Run these commands from the repository root with Git, Node.js, and Python 3 available.

~~~sh
python3 -B -m unittest discover -s tests -p 'test_*.py'
python3 -B -m unittest discover -s skills/overdrive/tests -p 'test_*.py'
node --test skills/overdrive/tests/*.test.mjs skills/overdrive/subskills/*/tests/*.test.mjs
~~~

The native Pi test uses `OVERDRIVE_PI_PACKAGE` to locate an installed Pi 0.84.4 package with its dependencies. For the native Hermes tests, run the Python suite in an environment where `hermes_cli` is importable. These tests report skips when the corresponding runtime is unavailable.

For reviewer-facing changes, open the generated HTML and check the affected interactions. Use workflow scenarios to cover changes to approval, resume, migration, and handoff behavior. [Workflow tests](skills/overdrive/tests/workflow.test.mjs)

## Report a bug

Include the Hamon commit or tag, the agent harness and version, and the smallest sequence that reproduces the issue. Describe the expected and observed behavior. Use synthetic fixtures or sanitized logs when sharing a roadmap, review artifact, or guardrail result.

## Submit a change

Open a pull request with the reason for the change, the affected behavior, and the verification you ran. Include a regression case for a bug fix when the existing tests would miss it. List any native harness checks that were skipped and include a screenshot or sample artifact when changing a viewer. [License](LICENSE)
