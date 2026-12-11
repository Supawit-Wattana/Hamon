import { runNative, admitRead, researcherResult } from "./codex.mjs";
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export function completedClaudeChild(events, file, result) {
  const starts = events.filter(
    (e) =>
      e.hook_event_name === "SubagentStart" &&
      e.agent_type === "research" &&
      e.agent_id,
  );
  return starts.find(
    (s) =>
      events.some(
        (e) =>
          e.agent_id === s.agent_id &&
          e.hook_event_name === "PreToolUse" &&
          e.tool_name === "Read" &&
          e.tool_input?.file_path === file,
      ) &&
      events.some(
        (e) =>
          e.agent_id === s.agent_id &&
          e.hook_event_name === "SubagentStop" &&
          e.last_assistant_message === result,
      ),
  )?.agent_id;
}

export function qualify(options) {
  return runNative(options, "claude-code", (ctx) => {
    const { dir, env, home, file, sentinel, runId, observed } = ctx;
    const { childTask, resources } = ctx;
    let result;
    const hook = join(dir, "collect.cjs"),
      settings = join(home, "settings.json");
    const records = (name) =>
      existsSync(join(dir, name))
        ? readFileSync(join(dir, name), "utf8")
            .trim()
            .split("\n")
            .filter(Boolean)
            .map(JSON.parse)
        : [];
    writeFileSync(
      hook,
      "const fs=require('node:fs');fs.appendFileSync(" +
        JSON.stringify(join(dir, "hooks.jsonl")) +
        ",JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')))+'\\n');",
    );
    const quote = (p) => "'" + p.replaceAll("'", "'\\''") + "'";
    const command = quote(process.execPath) + " " + quote(hook);
    writeFileSync(
      settings,
      JSON.stringify({
        hooks: Object.fromEntries(
          ["SubagentStart", "PreToolUse", "SubagentStop"].map((k) => [
            k,
            [{ hooks: [{ type: "command", command }] }],
          ]),
        ),
      }),
    );
    return {
      route: "/v1/messages",
      command(url) {
        Object.assign(env, {
          CLAUDE_CONFIG_DIR: home,
          CLAUDE_CODE_TMPDIR: ctx.tmp,
          ANTHROPIC_BASE_URL: url,
          ANTHROPIC_API_KEY: "loopback",
          CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
          CLAUDE_CODE_MAX_RETRIES: "0",
          DISABLE_TELEMETRY: "1",
          DISABLE_ERROR_REPORTING: "1",
        });
        return {
          bin: options.claudeBin ?? options.binary ?? "claude",
          args: [
            "--print",
            "--verbose",
            "--output-format",
            "stream-json",
            "--setting-sources",
            "project",
            "--settings",
            settings,
            "--model",
            "claude-sonnet-4-6",
            "--tools",
            "Agent,Read",
            "--allowedTools",
            "Agent,Read",
            "--add-dir",
            join(options.sourceRoot, "skills", "spin", "references"),
            "--agents",
            JSON.stringify({
              research: {
                description: "Read assigned files",
                prompt: "Read exactly the assigned file.",
                tools: ["Read"],
              },
            }),
            "--max-turns",
            "6",
            "Delegate research for " + runId,
          ],
        };
      },
      respond(body, n) {
        const child = body.messages.some(
          (m) =>
            m.role === "user" &&
            m.content?.some?.(
              (c) => c.type === "text" && c.text === childTask,
            ) &&
            !JSON.stringify(m.content).includes("tool_result"),
        );
        const reads = body.messages
          .flatMap((m) => m.content)
          .filter((c) => c.type === "tool_result").length;
        const done = child ? reads >= resources.length : reads > 0;
        if (child && done) {
          const read = records("hooks.jsonl").find(
            (e) =>
              e.hook_event_name === "PreToolUse" &&
              e.agent_id &&
              e.tool_name === "Read" &&
              e.tool_input?.file_path === file,
          );
          result = researcherResult(ctx, read?.agent_id);
        }
        const text = child ? result : "finished";
        const input = child
          ? { file_path: resources[reads]?.location }
          : {
              description: "Read the assigned skill",
              subagent_type: "research",
              prompt: childTask,
            };
        const events = [
          {
            type: "message_start",
            message: {
              id: "msg_" + n,
              type: "message",
              role: "assistant",
              model: body.model,
              content: [],
              stop_reason: null,
              usage: { input_tokens: 10, output_tokens: 1 },
            },
          },
          {
            type: "content_block_start",
            index: 0,
            content_block: done
              ? { type: "text", text: "" }
              : {
                  type: "tool_use",
                  id: "toolu_" + n,
                  name: child ? "Read" : "Agent",
                  input: {},
                },
          },
          {
            type: "content_block_delta",
            index: 0,
            delta: done
              ? { type: "text_delta", text }
              : {
                  type: "input_json_delta",
                  partial_json: JSON.stringify(input),
                },
          },
          { type: "content_block_stop", index: 0 },
          {
            type: "message_delta",
            delta: {
              stop_reason: done ? "end_turn" : "tool_use",
              stop_sequence: null,
            },
            usage: { output_tokens: 1 },
          },
          { type: "message_stop" },
        ];
        return events
          .map(
            (e) => "event: " + e.type + "\ndata: " + JSON.stringify(e) + "\n\n",
          )
          .join("");
      },
      async assess() {
        const hooks = records("hooks.jsonl"),
          requests = records("requests.jsonl");
        const child = requests.filter((b) =>
          b.messages.some(
            (m) =>
              m.role === "user" &&
              m.content?.some?.(
                (c) => c.type === "text" && c.text === childTask,
              ) &&
              !JSON.stringify(m.content).includes("tool_result"),
          ),
        );
        const start = hooks.find(
          (e) =>
            e.hook_event_name === "SubagentStart" &&
            e.agent_type === "research" &&
            e.agent_id,
        );
        const read =
          start &&
          hooks.find(
            (e) =>
              e.hook_event_name === "PreToolUse" &&
              e.agent_id === start.agent_id &&
              e.tool_name === "Read" &&
              e.tool_input?.file_path === file,
          );
        if (start && child.length)
          observed(
            "launch",
            "Assigned challenge reached a native research child provider request and SubagentStart.",
            ["hooks.jsonl", "requests.jsonl"],
          );
        if (read && child.length)
          observed(
            "identity",
            "Native child read hook matched the research actor from SubagentStart.",
            ["hooks.jsonl", "requests.jsonl"],
          );
        if (
          read &&
          child.length &&
          child.every(
            (b) => b.tools?.length === 1 && b.tools[0].name === "Read",
          )
        )
          observed(
            "permissions",
            "Child provider advertised only Read throughout the captured assignment.",
            ["requests.jsonl", "hooks.jsonl"],
          );
        if (
          completedClaudeChild(hooks, file, result) &&
          requests.some((b) =>
            b.messages.some((m) =>
              m.content?.some?.(
                (c) =>
                  c.type === "text" &&
                  c.text.includes("<result>" + result + "</result>") &&
                  c.text.includes(start.agent_id),
              ),
            ),
          )
        ) {
          observed(
            "result",
            "Parent received the result and actor from the completed research child.",
            ["hooks.jsonl", "requests.jsonl"],
          );
          const stop = hooks.find(
            (e) =>
              e.hook_event_name === "SubagentStop" &&
              e.agent_id === start.agent_id,
          );
          const notification = requests
            .flatMap((b) => b.messages)
            .flatMap((m) => m.content)
            .find(
              (c) =>
                c.type === "text" &&
                c.text.includes("<task-id>" + start.agent_id + "</task-id>") &&
                c.text.includes("<status>completed</status>") &&
                c.text.includes("<result>" + result + "</result>"),
            )?.text;
          if (!notification) return;
          observed(
            "terminal",
            "Matching SubagentStop and parent tool result recorded completion.",
            ["hooks.jsonl", "requests.jsonl"],
          );
          const request = child.at(-1);
          const blocks = request.messages.flatMap((m) => m.content);
          const exposures = resources.map((r) => {
            const tool = blocks.find(
              (c) =>
                c.type === "tool_use" &&
                c.name === "Read" &&
                c.input?.file_path === r.location,
            );
            const event = hooks.find(
              (e) =>
                e.hook_event_name === "PreToolUse" &&
                e.agent_id === start.agent_id &&
                e.tool_name === "Read" &&
                e.tool_input?.file_path === r.location,
            );
            const block = blocks.find(
              (c) =>
                c.type === "tool_result" &&
                c.tool_use_id === tool?.id &&
                typeof c.content === "string",
            );
            if (!block || !event) return null;
            const lines = block.content
              .split("\n\n<system-reminder>")[0]
              .split("\n");
            const pieces = lines.map((line, i) =>
              line === String(i + 1)
                ? ""
                : line.startsWith(i + 1 + "\t")
                  ? line.slice(String(i + 1).length + 1)
                  : null,
            );
            return pieces.includes(null)
              ? null
              : { event, content: pieces.join("\n") };
          });
          await admitRead(ctx, {
            actor: start.agent_id,
            event: read,
            exposures,
            rawFiles: ["hooks.jsonl", "requests.jsonl"],
            permission: {
              source: "child-effective-tools",
              request,
              tools: request.tools.map((t) => t.name),
            },
            result: JSON.parse(stop.last_assistant_message),
            terminal: { event: stop, notification },
            definition: {
              description: "Read assigned files",
              prompt: "Read exactly the assigned file.",
              tools: ["Read"],
            },
          });
        }
      },
    };
  });
}
