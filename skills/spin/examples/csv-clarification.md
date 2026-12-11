# Clarify CSV end-day semantics

Overdrive is at Implementation and asks whether the selected end date includes the whole UTC day. Spin reads the task's exact accepted requirement revision and records Overdrive → Hamon with the affected criterion and saved stage. Hamon cites an existing inclusive-UTC decision if available; otherwise it asks the requirement owner and leaves the exchange pending.

Spin records the answer and returns it to Overdrive. If the answer confirms existing terms, Overdrive records no-change/incorporation with the requirement proof and resumes only after all holds are resolved. If the owner instead changes the end date to exclusive, Hamon prepares a new accepted revision and Overdrive adopts the appropriate roadmap and plan amendments before resuming.

```text
$spin resume <exchange-id>
```

Expect the saved question, response status, exact evidence, and next owner. No new approval is invented by sending or answering the message.
