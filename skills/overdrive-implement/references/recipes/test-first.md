# Implement an approved plan with TDD

**Use when** an approved plan is ready for implementation or an approved test-first replay.

**Inputs.** Verify exact approval, the pre-edit Blueprint, the approved test plan, and any required guardrail.

## Procedure

### Test-first implementation

1. After the pre-edit map, confirm approved outcomes, layers, and verifiers. [Route coverage changes to the owning review](../../../overdrive-plan/references/test-design.md#freeze-the-denominators-before-approve).
2. Write the approved tests first, starting with any missing happy-path coverage. Run them on the baseline before the corresponding production edit. Put new coverage in new test files. Save [RED for the approved assertion](../test-results.md#record-named-test-results). Fix setup errors in scope and rerun. If a baseline test already proves the requirement, record the evidence and leave that behavior alone.
3. After verified RED, [implement](#choose-the-implementation) and make the approved tests pass. Run new tests, affected existing checks, and applicable feature checks. Rerun them after refactoring and save results for the current candidate.

If the hook is enabled, record the failing run and the test file hashes before the production edit. Submit test and production changes as separate tool calls. Refresh the failing-test evidence if the proof tests change.

**Existing test files are protected.** Edit, delete, or rename one only to correct a documented conflict with an approved requirement. Cite the requirement and identify the incorrect assertion or setup. Make the smallest correction and preserve the remaining coverage. Fix production code when the test expresses the approved requirement. If the requirement is ambiguous, hold the saved stage and ask for clarification through Plan Review or Roadmap Review.

Use the bundled [bounded experiment playbook](../../../overdrive/references/experiments.md) for approved metric work. Run the resulting candidate through Bug Finding and Quality.

### Choose the implementation

Follow the affected path and its callers from the implementation map. Use the first option that meets the approved behavior and fits the architecture.

1. Reuse behavior already implemented on another path in the repository.
2. Extend the layer, type, or helper that owns the behavior.
3. Use a standard library or platform capability, or a dependency the repository already uses.
4. Add the smallest readable change at the owning layer. Refactor within scope if the current structure prevents clear ownership.

Judge simplicity by how much code and behavior the project has to maintain. Preserve applicable validation, security, accessibility, data integrity, failure handling, and compatibility. Use the existing approval routes for changes to the plan or roadmap.

## Verify

Bind the expected RED, GREEN results, and scheduled checks to the approved terms and exact candidate. Run [implementation exit](../implementation.md#implementation-exit).

## Stop

If implementation exit verifies, prepare the required candidate Architecture evidence. For an unverified prerequisite, hold the saved stage and report the next action and owner.
