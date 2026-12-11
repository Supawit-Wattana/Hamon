import test from "node:test";
import assert from "node:assert/strict";
import { completedClaudeChild } from "./native-child/claude-code.mjs";
test("stop must match the launched actor, result and assignment", () => {
  const events = [
    { hook_event_name: "SubagentStart", agent_id: "a", agent_type: "research" },
    {
      hook_event_name: "PreToolUse",
      agent_id: "a",
      tool_name: "Read",
      tool_input: { file_path: "/skill" },
    },
    {
      hook_event_name: "SubagentStop",
      agent_id: "b",
      last_assistant_message: "done",
    },
  ];
  assert.equal(completedClaudeChild(events, "/skill", "done"), undefined);
  events[2].agent_id = "a";
  assert.equal(completedClaudeChild(events, "/skill", "wrong"), undefined);
  assert.equal(completedClaudeChild(events, "/skill", "done"), "a");
});
