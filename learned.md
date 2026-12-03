# Overdrive improvement directions

Use this file to tell the agent how we want Overdrive to improve. Add a short note in plain language. Include what prompted it or how we can tell the change helped when you have that information.

## Agreed directions

- Keep compact checkpoints opt-in while we test them on real tasks. Use the CSV date-range and cross-component fixtures to check that both views reach the same gate decisions. Measure tool-output bytes and label any live measurements of model tokens, elapsed time, and rework separately. [Small-context evaluation](skills/overdrive/references/small-context.md#evaluate-an-improvement)
- Turn recurring Overdrive problems into reproducible regression scenarios. Keep the evaluation fixed while testing one scoped change at a time. Present the evidence for review before adopting a trial as the next baseline. [Recurrence procedure](skills/overdrive/references/investigation.md#turn-recurrence-into-a-regression-scenario) · [Bounded experiments](skills/overdrive/references/experiments.md)

- Use a portable `overdrive wrap-up` command to capture reusable workspace lessons at pauses or handoffs. Open relevant lessons on future tasks and use recurring findings to propose skill improvements. [Wrap-up procedure](skills/overdrive/references/wrap-up.md)

## Proposals to discuss

<!-- Add the next direction as a bullet under the appropriate heading. -->
