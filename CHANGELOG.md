# Hamon Overdrive changelog

## Unreleased

- Reuse the latest saved Review revision when its content and governing evidence match the proposed update. Return the existing artifact and keep human decisions bound to the exact revision reviewed.
- Use a shared workspace version check in Doctor, record writers, live approval, and Review refresh. Preserve checkpoint and historical evidence inspection when an incompatible layout blocks writes.
- Route changed roadmap and plan terms to their owning review before normal resume. Keep affected tasks at their saved stage. Resume Git Handoff from the saved commit, endpoint, and outstanding checks.
- Generate new Hamon-assigned IDs with a short SHA-256 suffix and case-insensitive collision checks. Preserve imported and existing IDs.
- Record source-only Terraform reviews from local `.tf` files. Retain state → plan → AST precedence for resource context.
- Add a 12-case routing evaluator that checks worktree changes, saved checkpoints, and next actions. Report model tokens separately from checkpoint output bytes.
- Move stage guides and practices beside their owning sibling skills. Earlier reference paths and headings still lead to the current procedures.
- Use one command-route table, distinct Review modes, and a shared outcome format. Align sibling recipes around inputs, verification, and stopping conditions.
- Load focused workflow evidence references, operation recipes, and worked examples on demand. Install the Overdrive entrypoint and eight sibling skills together, with Wizard recipes for all six supported harnesses.
- Request Roadmap Review only for an exact revision ready for the next stage. Groom and Grind use frozen working snapshots before the owner approves delivery.
- Add a coarse-to-fine Grind stage for paper-only roadmaps. Map every coarse card to exact delivery cards, reopen Groom for readiness decisions, and verify promotion before Plan.
- Enforce forward-only checkpoint writes and delivery holds across stages. Preserve recovery decisions, keep superseded tasks out of the active queue, and verify the current handoff and integrated merge result before completion.
- Add a read-only `wrap-up` preview and an explicit save to `.overdrive/learnings.md`, with scoped lookup and evidence verification for future tasks.
- Add an opt-in compact checkpoint view and a repeatable comparison for evaluating context savings while preserving workflow decisions.

- After reporting readiness, `$overdrive init` reads existing workdir documents and summarizes project context with source links.
- Context-only exploration ends at a read-only summary with the layout status and exact source paths, including when invoked through `$overdrive groom`. The context pass skips generated Review pages and scratch inputs.
- Live delivery and covered edit hooks require an eligible roadmap task and follow the current checkpoint's workflow receipt. Saved handoffs still verify against their recorded receipt.
- Task-scoped Design approval rules bind the approved Design revision and the designated reviewer's decision to the plan.
- Grind splits tasks estimated at more than one hour of active work into verifiable subtasks using bounded research and Grillme. Plan uses the same procedure when the remaining work exceeds the limit.
- Test planning starts with the happy path and designs the minimum repository suite, scenario, and case coverage needed for the approved scope.
- Roadmap and plan drafts keep their version IDs through feedback on the same draft. Roadmap refinement, promotion, and amendments to approved records use distinct version IDs.
- Roadmap view corrections preserve the saved revision and approval. Corrections to roadmap content follow the existing draft and amendment review rules.
- Paper-only roadmap and plan versions hold delivery. Plan Review displays current readiness, and Quality honors a paused checkpoint even when candidate findings are verified.
- Review Overview includes open decisions across roadmap streams. Workspace init reports unreadable evidence folders while loading the remaining history. Use `grind --save` to carry research into a later review.
- Review UI guardrails check the exact revision for new Roadmap and Design decisions. Workflow schema 5 also checks the published Plan, Blueprint, and candidate at the delivery gates.
- `$overdrive multi-agent` adds opt-in native delegation while preserving existing task checkpoints and gates.
- Overdrive Wizard discovers native multi-agent configuration for all six supported harnesses and reports session availability and worktree verification separately. `$overdrive wizard setup --agent <name>` offers a worktree- and profile-scoped playbook opt-in.
- Wizard project setup appends the Overdrive workflow block to the worktree's `AGENTS.md` or creates it when absent. Inspection reports instruction loading separately from edit hook enforcement.
- Wizard optionally configures worker models through the selected harness. Setup previews native changes for approval, and inspection distinguishes configured routes from models observed during a worker run.
- Wizard uses a shared hook registration helper for all six harnesses. Preview binds the exact scope and configuration before apply, and Codex workflow status reuses the same registration check.
- Overdrive previews different context for local and cloud workers, constrains cloud sends to approved text and routes, and links dispatch metadata to task checkpoints.
- Wizard Doctor checks the installed skill, harness, worktree, and task readiness. The read-only walkthrough gives users copyable prompts, review checks, and optional step-by-step coaching.
- Roadmap acceptance is recorded before planning, and tasks bound to an amendment require a matching approved plan before covered edits. Earlier review rounds stay in history, and status lists eligible ready tasks without checkpoints.
- Workflow schema 4 binds candidate findings to Quality and Git handoff. Scheduled numeric targets compare proved observations to the accepted threshold.
- Resume guidance names the next action at each checkpoint. The compact checkpoint view is opt-in.
- The shared Plan tab formats draft and approved plans as navigable documents, preserves exact Markdown in **Source**, and compares saved versions alongside scope, checks, gates, and approval evidence.
- The Design tab uses one System Design map for component boundaries, data flows, and contracts. The inspector holds supporting screens and service contracts and gathers decisions across the revision.
- System Design reviews start with the governing task and review decision, trace affected paths and failure handling, and link material assumptions and design decisions to plan checks and declared Quality rules.
- Design reviews distinguish recorded decisions from verified approval, check the underlying design source during checkpoint sync, and support named walkthroughs and structured links from acceptance criteria to planned tests.
- The Design inspector shows planned test suites, scenarios, cases, setup, verifiers, and expected results for the selected revision.
- Test suite design marks suites, scenarios, and cases with Unit, Integration, Regression, and E2E badges.
- The Changes tab and Overview count can follow the active Git worktree in the local live review. The saved HTML still includes a worktree snapshot.
- Overview keeps the review queue in a horizontally scrolling row and shows pagination for decisions and issues independently. The compact theme picker opens a styled menu and marks the current setting.
- The Changes tab and Architecture’s Code map group changed files in expandable directory trees. The code map links mapped candidate files to their cards.
- Architecture Traceability follows code cards to the exact Design revision, roadmap acceptance criteria, and approved plan scope.
- The Traceability tab follows the selected roadmap task from requirements and scope through the plan and Design to the code map and Terraform evidence. It identifies missing links and distinguishes Terraform snapshots with different candidate digests.
- Review history groups revisions by roadmap stream, task ID, or stack. On wide screens it sits beside the map, with a clearer selection marker and readable dates. Selecting a revision opens its map or plan document.
- **Compare** uses the Snapshot canvas in Roadmap, Architecture, Infrastructure, and Design. Added, edited, and deleted cards and connections stay visible in the map, with previous details available in the inspector.
- The review tab for Terraform evidence is named **Infrastructure**.

## v0.1.2-beta

- Added a square Hamon repository icon and a 1280 × 640 GitHub social preview. Both use the gold lightning mark and plum palette. [Repository icon](docs/assets/hamon-repository-icon.png) · [Social preview](docs/assets/hamon-social-preview.png)

This pre-release also includes the [workflow and review updates documented for v0.1.1-beta](#v011-beta).

## v0.1.1-beta

- Bundled the implementation map and workflow playbooks. The current package runs without separate companion skill installations.
- Added workdir research before grooming, a focused decision interview, newest-first roadmap history, and quantitative Quality rules with explicit enforcement points.
- Added schema 3 workflow receipts. New plans bind approved RED assertions and named test targets. Implementation exit checks the frozen pre-edit map, and Quality checks the exact candidate review and the required human decision. Current requests for changes block handoff. Earlier approved receipts remain readable and verifiable.
- Expanded the shared review with revision comparison, map flows, Design decisions, and saved Terraform readiness and candidate evidence. Governing roadmap selection follows the task's approval or recorded revision order.
- Shortened command routing and added concise checkpoint output with pending recurrence alerts for fresh sessions.
- Added installer `--check` for package drift, native Codex `apply_patch` coverage, and native Hermes worker-profile coverage for oh-my-hermes.

## v0.1.0-beta

The first beta packages Overdrive’s AI-native delivery workflow, review workspace, and harness adapters.

- Groom a roadmap with human-reviewed gate rules, approve a task plan, deliver with test-first guardrails, and verify the Git handoff. Resume from saved checkpoints and evidence.
- Review current and historical Roadmap, Design, Architecture, and Infrastructure as Code evidence in one offline viewer.
- Install, upgrade, and uninstall Overdrive for Codex, Claude Code, Pi, oh-my-pi, Hermes Agent, and oh-my-hermes. The installer supports project and account scopes and keeps a rollback copy when upgrading a managed installation.
- Run `$overdrive migrate` after upgrading an existing workspace to prepare its storage and rebuild its review page. Run `$overdrive migrate <task>` to adopt or reconcile one existing task.

In this tag, implementation requires the separate Floorplan skill. Use `$overdrive wizard` to check the active harness and register the optional edit guardrail. Codex hook trust requires confirmation in the harness. oh-my-hermes uses the adapter for the worker’s actual executor. [Requirements and harness support](README.md#harness-compatibility)

Install with `--ref v0.1.0-beta`, or extract that tag's source archive and run `install.py --local`. [v0.1.0-beta source](https://github.com/Supawit-Wattana/hamon/tree/v0.1.0-beta)
