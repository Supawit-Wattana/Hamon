---
name: overdrive-architecture-review
description: Use when an Overdrive task needs a focused architecture walkthrough for human review of its implementation.
---

# Overdrive architecture review

Turn the approved plan, exact candidate, and source evidence into a short reviewer walkthrough. Link the interactive map and guide the reviewer through the affected entry point, boundary, and dependencies.

## Prepare the review during delivery

1. Reconcile the task's approved plan and starting inventory with the candidate. Identify task-owned changes and contextual paths, including new or deleted files.
2. Invoke the [Overdrive architecture map subskill](../overdrive-architecture-map/SKILL.md). Use the harness's skill invocation if available or read and apply the linked subskill. Build and check the candidate-specific HTML from the active worktree. Record the Git base, candidate digest, and map link in the same task record.
3. Verify the important relationships in the candidate source. Label confirmed and unverified relationships and show any coverage gaps. If the map cannot be produced or verified, record the blocker at the review checkpoint with its next action and owner.

## Present one brief

Put one **Architecture review** section in the existing task record. Present the following in review order.

- **Change and impact.** Name the behavior and affected boundary. Link the interactive map and the exact candidate reference.
- **Review path.** Point to the component and file cards that explain the change. For each step, cite the source path or line and state what the reviewer should check.
- **Evidence and open questions.** Connect the candidate's test and review evidence to the approved behavior. Name the owner and next check for each unresolved point.

During delivery, refresh the map and brief for a changed candidate before another Quality review. During standalone review, verify the saved map with the architecture map subskill's read-only check and inspect the current candidate. If the map is stale or missing, report that in the response and give the delivery owner the next action. Return the brief or corrections in chat and preserve the standalone review's read-only boundary.
