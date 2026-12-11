# Implement an approved plan with TDD

**Use when** an approved plan is ready for implementation or an approved test-first replay.

**Inputs.** Verify exact approval, the pre-edit Blueprint, the approved test plan, and any required guardrail.

## Procedure

### Test-first implementation

1. After the pre-edit map, confirm approved outcomes, layers, and verifiers. [Route coverage changes to the owning review](../../../overdrive-plan/references/test-design.md#freeze-the-denominators-before-approve).
2. Write the approved tests first, starting with any missing happy-path coverage. Run them on the baseline before the corresponding production edit. Put new coverage in a new file or append it after the complete existing file, preserving every original byte and its executable mode. Save [RED for the approved assertion](../test-results.md#record-named-test-results). Fix setup errors in scope and rerun. If a baseline test already proves the requirement, record the evidence and leave that behavior alone.
3. After verified RED, [implement](#choose-the-implementation) and make the approved tests pass. Run new tests, affected existing checks, and applicable feature checks. Rerun them after refactoring and save results for the current candidate.

Carry verified [architecture decisions](../../../overdrive-plan/references/recipes/architecture-decisions.md) into the Blueprint as constraints on the affected components. Verify those constraints with their linked checks and record the result against the exact candidate. If a constraint needs to change, hold the saved stage and route the affected terms through their owning review.

If the hook is enabled, record the failing run and the test file hashes before the production edit. Submit test and production changes as separate tool calls. A current RED witness is immutable through its GREEN and finish. Add further cases in a new file or a later task/attempt with fresh RED; never silently replace that witness.

**Existing test assertions are protected.** Byte-preserving append-only coverage is allowed before the current attempt’s RED when it implements the approved test plan. Keep the original trailing newline and executable mode. The live hook recognizes complete UTF-8 writes, unique replacements that append only, and single-file Codex patches with an explicit EOF marker. Other edit shapes retain protection; use a supported append or a new file. Final verification still requires a verified completed task for milestone additions and the original mandatory results. Byte retention does not prove semantic independence: added code must not override, skip, intercept, or weaken existing assertions or their setup.

Rewrite, delete, or rename an existing test only to correct a documented conflict with an approved requirement. Cite the requirement and identify the incorrect assertion or setup. Make the smallest correction and preserve the remaining coverage. Fix production code when the test expresses the approved requirement. For ambiguity, apply [decision triage](../../../overdrive/references/open-decisions.md); hold only affected work when the needed decision is Critical or High and no authorized alternative exists.

Use the bundled [bounded experiment playbook](../../../overdrive/references/experiments.md) for approved metric work. Run the resulting candidate through Bug Finding and Quality.

### Choose the implementation

Follow the affected path and its callers from the implementation map. Use the first option that meets the approved behavior and fits the architecture.

1. Reuse behavior already implemented on another path in the repository.
2. Extend the layer, type, or helper that owns the behavior.
3. Use a standard library or platform capability, or a dependency the repository already uses.
4. Add the smallest readable change at the owning layer. Refactor within scope if the current structure prevents clear ownership.

Judge simplicity by how much code and behavior the project has to maintain. Preserve applicable validation, security, accessibility, data integrity, failure handling, and compatibility. Use the existing approval routes for changes to the plan or roadmap.

For a [chosen design pattern](../../../overdrive-plan/references/recipes/design-patterns.md), implement the planned behavior test first. Include an approved structural check when the plan defines a dependency or interface constraint.

## Verify

Bind the expected RED, GREEN results, and scheduled checks to the approved terms and exact candidate. Run [implementation exit](../implementation.md#implementation-exit).

## Stop

If implementation exit verifies, prepare the required candidate Architecture evidence. For an unverified prerequisite, hold the saved stage and report the next action and owner.
