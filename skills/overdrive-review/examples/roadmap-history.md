# Roadmap history walkthrough

Legacy task example. For new delivery, use the [milestone workflow](../../overdrive/references/milestone-workflow.md).

Run the [roadmap history example](roadmap-history.mjs) with an existing scratch directory. It creates an isolated workspace and prints the link to its Roadmap tab. Resolve `<review-skill>` to the installed `overdrive-review` directory.

```sh
node "<review-skill>/examples/roadmap-history.mjs" .hamon/scratch
```

1. Select **R10-48DB4AC7E8D1**. The latest draft adds comma escaping to `REPORT-CSV-EXPORT-A3AAACA5B556`. In **Gates → Quality**, verify the `4/4` target, verifier, and failure route.
2. Select **Compare** and choose **R9-6984B1A767B1**. Select the edited CSV task to compare its acceptance criteria and open **Evidence → Revision field changes** for the Quality target change. The sample's roadmap lists revisions in descending numeric prefix order. Each frozen snapshot links to the proof for its own source section. [Shared roadmap order](../../overdrive/references/task-state.md#roadmap-order)

Example message for the agent to give the reviewer:

> R10-48DB4AC7E8D1 is ready for Roadmap Review. It adds CSV comma escaping and raises the required suite result to 4/4 scenarios passing. Open that revision and check the Quality rule. Please accept the revision or tell me what to revise. After acceptance, the next action is to plan `REPORT-CSV-EXPORT-A3AAACA5B556`.
