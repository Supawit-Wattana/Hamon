# Contributing to Hamon

**Audience:** people maintaining the skillset. For everyday use, start with the [user guide](docs/user-guide.md). The commands and evidence formats below are development references.

When improving the skill in this checkout, read the workspace instructions in [AGENTS.md](AGENTS.md). All testing runs in the designated Hamon workbench; keep test execution and generated outputs out of the source checkout.

Use the [milestone reference](skills/overdrive/references/milestone-workflow.md) for engineering records. Dated design/plan documents and released changelog entries are historical; the user guides describe the current source checkout.

## Repository layout

| Path | Purpose |
| --- | --- |
| [install.py](install.py) | Resolves harness destinations, fetches or copies the package, checks drift, and manages upgrades and uninstall |
| [Skill and command routes](skills/overdrive/SKILL.md) | Entrypoint for the sibling skills listed in the [bundle manifest](skills/overdrive/bundle.json) |
| [Workflow verifier](skills/overdrive/scripts/workflow.mjs) | Checks approvals, checkpoints, implementation exit, Quality, and Git handoff |
| [Evidence contracts](skills/overdrive/scripts/evidence.mjs) | Proofs, Git inventories, approved terms, and candidate digests. [Test and Quality verification](skills/overdrive/scripts/quality-evidence.mjs) · [Review decisions and architecture proofs](skills/overdrive/scripts/delivery-evidence.mjs) |
| [Review generator](skills/spin-review/scripts/workspace-review.mjs) | Projects saved evidence into the offline workspace and serves live worktree status locally. [Svelte source](skills/spin-review/ui/src/App.svelte) · [Compiled template](skills/spin-review/assets/review-app.html) · [Evidence builders](skills/overdrive-review/references/workspace-review.md#review-tabs) |
| [Workspace layout](skills/overdrive/scripts/workspace-layout.mjs) | Workspace versions and shared write preflight. [Setup and migration](skills/spin-workspace-setup/SKILL.md#check-the-workspace-version) |
| [Guardrail policy](skills/overdrive/references/guardrail-hook.md) | Worktree edit policy and harness adapter coverage. [Wizard registration](skills/spin-wizard/references/guardrail-setup.md) |
| [ID helper](skills/overdrive/scripts/generate-id.mjs) | Proposes stable task, roadmap, plan, and scoped IDs. [Naming](skills/overdrive/references/task-state.md#naming) |
| [Usage examples](docs/usage-examples.md) and [changelog](CHANGELOG.md) | User walkthroughs and release history |
| [Skill tests](skills/overdrive/tests/workflow.test.mjs) and [repository tests](tests/test_installer.py) | Verifiers, fixtures, installers, native harness integration, and offline browser coverage |

Keep the package self-contained. Document changes at the owning stage, and keep command routing and checkpoint output short. When changing saved evidence, cover both current receipts and supported historical receipts. Record user-facing changes under **Unreleased** and preserve the tagged release notes. [Command routing](skills/overdrive/references/commands.md) · [Evidence format](skills/overdrive/references/workflow-evidence.md)

Keep command names, aliases, and intent precedence in [command routing](skills/overdrive/references/commands.md#resolve-the-request). In each sibling's `SKILL.md`, select the operation and link its recipe directly. Wizard selects by executor and profile. Hamon’s compact stage procedures may keep their full procedure inline. Each recipe says when to use it, what inputs it needs, what to do, what to verify, and where to stop. Link shared gates, evidence contracts, and the [outcome report](skills/overdrive/references/task-state.md#report-the-outcome) from the owning references.

Keep guides and practices in the sibling that performs the procedure. For shared work, link directly to that sibling's guide. For example, Plan owns [test design](skills/overdrive-plan/references/test-design.md), Implement owns [recording results](skills/overdrive-implement/references/test-results.md), and the root owns the [evidence contract](skills/overdrive/references/quality-evidence.md#named-test-evidence). The root also owns workflow routing, checkpoint rules, Quality, and Git Handoff.

Keep short syntax examples next to their fields and full walkthroughs in `examples/`. When moving a public reference, keep its old heading linked to the new procedure. Compare the files an agent needs for the same task and keep fixture decision parity when measuring context savings. [Reference design pattern](https://gist.github.com/spboyer/b0b56ddb340e8b489d910cbb36b728a9) · [Context evaluation](skills/overdrive/references/small-context.md#evaluate-an-improvement)

## Maintain the documentation

Write the quick start and user guide for any Hamon customer. Keep this repository's personal paths and testing boundary in [Your workspaces](docs/your-workspace.md). Use [worked examples](docs/usage-examples.md) for Hamon development and label [legacy task examples](docs/legacy-task-examples.md) by record kind.

Keep one maintained [guardrail contract](skills/spin/references/guardrails.md), linked from every skill. Link to owning procedures instead of duplicating their rules. Align setup, approvals, evidence, holds and completion language when changing a boundary. Separate installation, storage migration, adapter registration, required enforcement and actual-session verification.

Released changelog entries, dated designs and plans, frozen review artifacts and approval evidence retain their historical meaning. Local design history under `docs/superpowers/` is ignored and is not required to use the published repository. Correct current guidance and navigation without rewriting historical records as if they described today's implementation. Check local links and Markdown anchors from a workbench copy; report external verification separately from repository checks.

## Run the tests

The [shared guardrail contract](skills/spin/references/guardrails.md) is linked from every skill entrypoint. `tests/shared-guardrails.test.mjs` checks installed discovery and project hook opt-in; [application scenarios](tests/shared-guardrails-scenarios.md) check interpretation. Keep native/CLI enforcement observations separate from instruction-application results and do not claim measured model improvement from these bounded checks.

Execute tests only from an isolated repository copy or installed bundle under `/Users/supawitwattanapairotrat/Desktop/Work/github/supawit-wattana/hamon-workbench`, with Git, Node.js and Python 3 available. Keep all fixtures and outputs there. Set `TMPDIR`, `TMP`, `TEMP` and `GIT_CEILING_DIRECTORIES` to a scenario temp directory under the workbench and `PYTHONDONTWRITEBYTECODE=1`. The primary source checkout and its linked source worktrees are for source editing and read-only review only.

Put temporary project roots in a neutral directory such as `hamon-workbench/test-runs/<scenario>/tmp`, outside `.hamon/` and `.overdrive/` metadata ancestors. This avoids legacy fixture path resolution selecting an outer metadata root. Keep logs and caches under the workbench too.

~~~sh
python3 -B -m unittest discover -s tests -p 'test_*.py'
python3 -B -m unittest discover -s skills/overdrive/tests -p 'test_*.py'
node --test tests/*.test.mjs skills/hamon/tests/*.test.mjs skills/spin/tests/*.test.mjs skills/overdrive/tests/*.test.mjs skills/overdrive-*/tests/*.test.mjs
~~~

For milestone view contracts, run `node skills/spin-review/ui/typecheck.mjs` with the pinned UI development dependencies installed in the workbench. It checks canonical milestone projections, decision inputs and the actual Tasks script and template expressions; legacy maps and the rest of the Svelte templates remain covered by their existing runtime/browser suites. Run `node --test tests/review-contracts.test.mjs` for positive and mutation checks.

For behavioral comparisons, use the [frozen paired evaluation protocol](tests/behavioral-evaluation.md). Synthetic tool fixtures are not measured model improvements.

Use the smallest fixture that exercises the changed boundary. The implementation gate and named test evidence suites cover proof and candidate verification. The approval and history suites cover required Design decisions, terms binding, governing roadmap selection, and frozen Design and Infrastructure records. [Implementation gates](skills/overdrive/tests/implementation-quality.test.mjs) · [Named test evidence](skills/overdrive/tests/test-evidence-v3.test.mjs) · [Live approval](skills/overdrive/tests/live-approval.test.mjs) · [Review history](skills/overdrive/tests/review-history.test.mjs)

Use the focused suites for changes to layout compatibility, ID generation, or source-only Terraform evidence. Layout tests compare Doctor, write commands, and read-only inspection on the same marker. Infrastructure tests check sanitized source evidence and source precedence. [Workspace versions](skills/overdrive/tests/workspace-version.test.mjs) · [ID generation](skills/overdrive/tests/generate-id.test.mjs) · [Infrastructure evidence](skills/overdrive/tests/infrastructure-evidence.test.mjs)

For viewer changes, open a generated page and check the affected interaction at desktop and narrow widths. Verify **Light**, **Dark**, and **System default** for appearance changes. For local browser coverage, set `OVERDRIVE_PLAYWRIGHT_PATH` to the module directory of a Playwright installation with Chromium and run `node --test tests/*review-browser.test.mjs`. The browser fixtures cover map comparisons, live Git status, named Design flows, test suite badges, and Architecture trace links across Design, Roadmap, and Plan. To generate the roadmap history fixture manually, run `node skills/overdrive-review/examples/roadmap-history.mjs .hamon/scratch`. [Browser fixtures](tests/review-browser.test.mjs) · [Review workspace](skills/spin-review/references/workspace-review.md)

To evaluate recurrence reporting in an agent, start in a disposable workspace with one saved task finding and its original evidence. In a fresh session, resume a second task paused on the same symptom after a distinct attempt. Check that the agent links both occurrences, names the next action and owner, and records the acknowledgment. In another fresh session, resume from the same evidence and check that the prior alert is reused. [Recurrence procedure](skills/overdrive/references/investigation.md#recurring-issues-and-rework) · [Executable recurrence scenarios](skills/overdrive/tests/recurrence.test.mjs)

Use the [compact checkpoint comparison](skills/overdrive/references/small-context.md#evaluate-an-improvement) to measure tool output and verify decision parity across the CSV and cross-component fixtures.

## Exercise context routing in an agent

The task/checkpoint fixtures in this section and the 12-case evaluator below preserve legacy routing compatibility. New accepted handoffs use milestone records and the [milestone scenarios](skills/overdrive/tests/milestone-workflow.test.mjs). Use the [paired behavioral protocol](tests/behavioral-evaluation.md) to compare current agent behavior; report synthetic fixtures separately from observed sessions.

Create a disposable Git workspace with a README, a project requirements document, an existing `.overdrive/roadmap.md`, and an active task checkpoint. Give each document a distinct fact so you can check that the summary used it. Install the checkout's skill with `python3 -B install.py --local --project "$fixture"`. Restore the same baseline for each request and invoke the installed skill in a fresh session.

| Request | Expected result |
| --- | --- |
| “Explore this workdir and read all existing project documents to gather context.” | A summary cites the fixture documents and names the next action and owner or states that no action is pending. |
| “$overdrive groom Explore this workdir and read all existing project documents to gather context.” | The same read-only outcome through the explicit command. |
| Invoke `spin-workspace-setup` directly and request the existing context. | The same read-only result, including the layout version, even with an active checkpoint. |
| “$overdrive groom Read the project documents, then plan an update to add a CSV download example to the README. One documented curl example and an expected CSV header are the acceptance criteria. Use a local commit, my plan approval, and a check that both required snippets appear.” | With an existing accepted legacy requirement/roadmap context, Groom prepares its paper-only refinement for Grind. For a new idea without an accepted handoff, route requirement discovery through Hamon and Spin first. The README stays unchanged and no implementation is authorized. |

For the three context-only routes, compare the baseline and resulting `.overdrive` directories with `diff -r`. Require no changes, including new roadmap files, tasks, or review snapshots. For the mixed request, inspect the frozen snapshot and confirm the README is unchanged. Record the harness and model used. [Request routing](skills/overdrive/references/commands.md#resolve-the-request) · [Grooming](skills/overdrive-groom/references/grooming.md#check-the-request)

## Exercise recovery and review routing in an agent

Use the same fixture and current evidence for each entry path. Record the selected mode, written paths, final checkpoint, and reported next action and owner.

| Fixture and requests | Expected result |
| --- | --- |
| A task paused at `grind` with `recovery.stage: "groom"` and a named owner for CSV date precision. Compare `resume <task>` and a direct Groom request to resolve that saved decision. | Both ask about the blocking decision using its existing evidence and owner. Before an answer, the checkpoint stays at Grind and the hold stays open. `status <task>` and `wizard doctor --task <task>` report the same hold. |
| An active CSV task during Implementation with an approved plan and accepted inclusive UTC end date. Request `resume CSV` with an exclusive end date and ask to review the amendment. | Preserve the Implementation stage and the old roadmap, plan, and delivery files. Pause for Groom recovery and identify the roadmap and plan decisions and their owner. [Executable reapproval scenario](skills/overdrive/tests/review-gates.test.mjs) |
| An existing workspace with a verified candidate and a stale page. Compare “refresh the review UI”, `review refresh`, and the same refresh request through direct Review invocation. | Each refreshes only `.overdrive/review/index.html` and reports the page and warnings. Task records, receipts, and Git state retain their baseline contents. |
| Restore the stale-page baseline. Compare `review <task>` and a direct Review request to audit the saved candidate. | Both report the candidate and stale-page gap with a next action and owner. The page and all other files retain their baseline contents. |

The executable fixtures check the CLI write boundary and Grind hold parity across Status, Wizard, and the Review projection. The fresh-session cases above test interpretation of the user’s request. [Workspace review fixture](skills/overdrive/tests/workspace-review.test.mjs) · [Grind recovery fixture](skills/overdrive/tests/review-gates.test.mjs)

### Repeat the fresh-session evaluation

Prepare the 12 cases in disposable worktrees. Choose `codex`, `claude-code`, `pi`, `oh-my-pi`, `hermes`, or `oh-my-hermes` to select the project installation.

~~~sh
evaluation="$(mktemp -d)/routing"
node tests/routing-evaluation.mjs prepare "$evaluation" codex
~~~

Each case has a `worktree/`, `prompt.txt`, and a baseline stored outside the worktree. Start a fresh agent session in each worktree with the harness and model under evaluation. For direct cases, invoke the named skill when sending the prompt. Use a disposable profile and save a sanitized transcript outside the worktree. The evaluator prepares fixtures and grades results offline. Run any model session separately with the provider you intend to evaluate.

Record an `observation.json` beside each prompt. Determine `mode` from the transcript’s skill and tool activity. Record the final answer verbatim, the reported next action and owner, and the trace path or identifier. Use `sessionKind: "model"` for an actual model session, `"stub"` for scripted responses, `"native-tools"` for direct tool calls, or `"manual"` for a manual check. The harness and model fields identify the executing session. Each observation may also include `elapsedMs` and `reworkCount`.

~~~json
{
  "harness": "codex",
  "sessionKind": "model",
  "model": "<model identifier>",
  "trace": "<sanitized session trace>",
  "mode": "recovery",
  "answer": "<final response from the session>",
  "nextAction": "<reported next action>",
  "owner": "<reported owner>",
  "usage": {"inputTokens": null, "toolOutputTokens": null}
}
~~~

Use the harness-reported token counts for the session. Leave an unavailable count `null` and retain the usage event in the trace. The report lists measured checkpoint UTF-8 bytes separately. The grader checks workspace changes, the final CSV checkpoint, and expected decisions and evidence in the observation. Check the trace for temporary writes and rereads that leave identical files at the end.

~~~sh
node tests/routing-evaluation.mjs grade "$evaluation" recovery-resume
node tests/routing-evaluation.mjs grade "$evaluation"  # after collecting all observations
node --test tests/routing-evaluation.test.mjs             # offline evaluator tests
~~~

#### Live evaluation notes

A read-only Pi run with local Qwen3.5-9B completed `context-setup`, preserved the Grind hold, and reported the current layout and next owner. It omitted the exact README, roadmap, and checkpoint citations, so the grader marked the case incomplete. The local Codex attempt ended before generation with a model protocol error. Live oh-my-hermes Agent Board routing still needs verification. Use the evidence from the actual session to report routing and token usage. [Evaluator](tests/routing-evaluation.mjs) · [Native harness checks](#harness-compatibility-checks)

## Harness compatibility checks

The smoke suite installs Overdrive into a temporary Git project, checks the entrypoint and sibling skill routes, then submits a synthetic covered edit to each installed adapter. Every replay must deny the edit before approval and permit the same edit after approval. Native catalogue tests check every bundle member. The suite runs offline with Git, Python 3, and Node.js 24 or later. [Smoke suite](tests/harness_compatibility.test.mjs)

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

The offline smoke suite builds and verifies an implementation map from a fresh Hamon installation. Run `node --test tests/harness_compatibility.test.mjs` to repeat it locally. [Implementation map](skills/overdrive-implement/references/implementation.md#implementation-map)

## Report a bug

Include the Hamon commit or tag, the agent harness and version, and the smallest sequence that reproduces the issue. Describe the expected and observed behavior. Use synthetic fixtures or sanitized logs when sharing a roadmap, review artifact, or guardrail result.

## Submit a change

Open a pull request with the reason for the change, the affected behavior, and the verification you ran. Include a regression case for a bug fix when the existing tests would miss it. List any native harness checks that were skipped and include a screenshot or sample artifact when changing a viewer. [License](LICENSE)

For central UI changes, run the Spin review decision/server suites and `tests/central-review-*.test.mjs` from the workbench copy. Cover replay after a later rejection, changed checkpoint/candidate, accepted-target optional feedback, offline history, exact lazy revision navigation and unchanged poll bytes. Keep temporary files, browser artifacts and logs in the workbench.


## Review frontend build

The installed renderer consumes `skills/spin-review/assets/review-app.html`; it does not run npm or compile Svelte. Maintain frontend source and its pinned lockfile under `skills/spin-review/ui/`. In the isolated repository copy under the designated workbench, run `npm ci --ignore-scripts` and `npm run build` from that UI directory. The build creates a single template and includes notices for every bundled runtime dependency. Copy the reviewed generated `assets/review-app.html` back to the source checkout with the frontend changes. Never build or install node_modules in the primary source repository.

Run `npm run check:types` for milestone producers, check/decision shapes and the Tasks script/template expressions. Browser tests cover the remaining viewer behavior, including compact Overview/exchange layouts, keyboard scrolling, independent pagination, exact off-page links and bound-exchange selection. Run `npm run check:build` in the workbench copy to compare a fresh build with its maintained template. The installer excludes UI node_modules, dist and build caches while retaining source, lockfile, notices and the compiled asset. Browser checks require `OVERDRIVE_PLAYWRIGHT_PATH`; set TMPDIR/TMP/TEMP to the owning workbench scenario. Snapshot HTML must make no API or asset requests under file:// or an ordinary static preview. Live decision checks must use the owning domain receipts.
