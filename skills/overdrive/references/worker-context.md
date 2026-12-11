# Context for local and cloud workers

For new specialist assignments use [Spin's portable contract](../../spin/references/delegation.md) and `spin/scripts/delegation.mjs prepare`. This helper also accepts typed `work:{kind:'milestone',milestoneId,taskId?,epoch?}` with the actual saved stage, or `work:{kind:'requirements',revision:{path,sha256}}` for exact draft research/review. Milestone context resolves current plan/task-set/epoch and baseline without legacy task files. Requirements-only preflight may precede Git initialization. Never supply both `work` and legacy `task`.

The legacy `task` examples and contextDispatch checkpoint receipt below remain for saved legacy workflows. Milestone delegation retains its assignment/context receipt through the shared contract and uses current domain result writers; do not attach it through a fabricated legacy checkpoint. Read [specialist onboarding](../../spin/references/harness-onboarding.md) for six-harness mappings and observed capability boundaries.

## Prepare an assignment

Run preflight from the task worktree in a trusted local process, before giving private context to a cloud coordinator or worker. Use the current [checkpoint](task-state.md#record-a-checkpoint), [Context sources](task-state.md#context-sources), approved plan, and candidate to select the smallest set of inputs. The assignment includes the outcome, applicable requirements, constraints, and expected result.

- **Local** uses an observed local inference route. Confirm the native worker's effective endpoint and fallback behavior, including proxies. Use a scoped worktree and pass the section or file links the worker needs. Limit each assignment to the model's usable context and reserve room for tool output. The helper checks the byte budget of the initial payload.
- **Cloud** uses an explicitly approved provider route and locally reviewed excerpts. Prepare the assignment and excerpts inside the local environment. The bundled sender makes a fresh text-only request through an approved OpenAI-compatible Chat Completions endpoint. Its request contains the selected model, assignment, and excerpts. It carries no inherited conversation, tools, local source paths, or checkpoint. Use cloud responses as proposed findings or changes and verify them in the worktree.

Use a local request in `.hamon/scratch/` or pass `-` for a JSON request on standard input during read-only work. For example, a cloud reviewer for a CSV date-range task can review the inclusive-boundary behavior and one sanitized test result.

~~~json
{
  "task": "CSV-DATE-RANGE-928AB4095AD8",
  "stage": "review",
  "role": "reviewer",
  "route": {
    "mode": "cloud",
    "harness": "oh-my-pi",
    "profile": "default",
    "provider": "approved-provider",
    "model": "<available-model>",
    "endpoint": "https://provider.example/v1/chat/completions"
  },
  "maxInputBytes": 4000,
  "assignment": "Review date-range boundary coverage. Return findings and proposed tests.",
  "sources": [
    {"path": "docs/export.md", "excerpt": "Both boundary dates are inclusive."},
    {"path": "tests/export.test.ts", "excerpt": "Tests cover same-day exports and both boundary dates."}
  ]
}
~~~

For a local coder, set `mode` to `local`, set the observed native provider and model, and list paths for the parser, export handler, and test fixtures instead of excerpts. Use the task's active stage. For an unsaved grooming request, use `task: null` and `stage: "groom"`.

## Approve a cloud route

With the workspace owner's approval, save `.hamon/config/context-policy.json` with `schemaVersion: 1` and a `cloud` list. Each grant specifies `role`, `provider`, `model`, exact HTTPS `endpoint`, `maxInputBytes`, and a list of exact repository-relative `sources`. If the endpoint needs authentication, set `keyEnv` to the name of the locally supplied environment variable. Keep the credential in the environment. Review the provider's upstream routing when approving the endpoint, including gateway fallbacks and where it may send data. Treat unresolved routes as unavailable for private context.

Run from the intended worktree using the installed package.

~~~sh
helper="<installed-overdrive>/scripts/worker-context.mjs"
node "$helper" preview .hamon/scratch/context-request.json
~~~

For local work, use the preview payload with the verified native worker. For cloud, show the workspace owner the destination, exact payload, and input size in a local interface. On approval of that preview and explicit dispatch authorization, run the sender with its returned preview token.

~~~sh
node "$helper" send .hamon/scratch/context-request.json "<preview>"
~~~

A change to the route, grant, assignment, source revision, or task binding requires a fresh preview. Pause if the route is unavailable. A switch from local to cloud requires its own grant and context approval. If delivery times out, report it as unconfirmed and get approval before another send. The byte limit and allowlist bound the approved payload. Review the exact text for sensitive details before approval.

## Save dispatch evidence

During a writable task, save only the returned `receipt` as task evidence under `.hamon/evidence/context/` with the task ID and a short SHA-256 suffix. Use `workflow.mjs proof` to link it as `contextDispatch` in the checkpoint. For a native local run, record `observedModel` from native metadata when available. Confirm a provider-reported model alias or unexpected model before relying on the result. Keep the request and transcript out of the receipt. For unsaved or read-only work, report the route and result without creating a task.

On resume, use the current sources and route to prepare a fresh assignment. Dispatch evidence is historical. Roadmap, Approve, Quality, and Git handoff still use the exact workflow evidence and human decisions.
