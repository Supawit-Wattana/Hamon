# Recover after a base change or plan amendment

**Use when** the approved base or plan changed during delivery and earlier work may need to be carried forward.

**Inputs.** Read the saved plan, base, inventory, worktree, candidate or commit, and previous evidence. Keep the original proofs available.

This amendment procedure applies when the approved base or terms actually change. For a failed check or runner repair with unchanged terms, use [scoped verification recovery](../../../overdrive/references/verification-flow.md#scope-recovery-to-the-dependency) within existing authority. A valid milestone child split retains its governing approval and saved stage under [milestone task refinement](../../../overdrive/references/milestone-workflow.md#refine-work-within-an-approved-commitment).

## Procedure

1. Pause delivery. Record the prior plan, base, worktree, candidate or exact commit, and evidence links. Preserve the existing worktree and inventory. For a commit already at handoff, try verifying that exact commit before considering a new base.
2. Compare the prior inventory and current diff. Identify task-owned work to carry forward and overlapping user edits. For test-first replay, prepare an isolated worktree at the intended base with the carried production change set aside. For edits already present at the new starting point, name the exact paths and request explicit adoption if those edits should enter the new candidate. [Inventory and adoption](../../../overdrive/references/approval-evidence.md#plan-approval)
3. Capture the intended starting inventory and present the amended plan with its carry-forward choices. Route changed scope or requirements to Roadmap Review first. Once approved, bind the new receipt and build its Blueprint before applying task edits. Keep the earlier receipt and artifacts at their original paths.
4. Replay the approved test on the new baseline, save the observed RED for the new terms, and reapply the approved production delta. Run the required checks and review the resulting candidate. If a protected test needs changing, follow the requirement-conflict rule. If the expected baseline failure cannot be demonstrated, record that gap and route it through Approve or the applicable legacy procedure. [Test-first and legacy evidence](../../../overdrive/references/workflow-evidence.md#legacy-evidence)

## Verify

Verify the amended approval and Blueprint before replay. Check RED against the new baseline and verify the resulting candidate under the amended terms.

## Stop

If the new approval or required proof is missing, keep the saved stage and report the decision or recovery owner. Hand verified work back to the authorized delivery route.
