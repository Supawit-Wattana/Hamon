import { pathToFileURL } from "node:url";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { once } from "node:events";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
  existsSync,
  readdirSync,
  realpathSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { createHash, generateKeyPairSync, sign, randomUUID } from "node:crypto";

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function prepareRead(ctx) {
  const { project, options, runId, report, file } = ctx;
  const library = (path) =>
    import(pathToFileURL(join(options.sourceRoot, "skills", path)));
  const { saveRequirementsRevision } = await library(
    "overdrive/scripts/requirements-evidence.mjs",
  );
  const { prepareDelegation } = await library(
    "spin/scripts/delegation-packet.mjs",
  );
  const { resourceLocation } = await library(
    "spin/scripts/delegation-instructions.mjs",
  );
  mkdirSync(join(project, ".hamon"));
  writeFileSync(
    join(project, ".hamon", "workspace.json"),
    JSON.stringify({ schemaVersion: 4 }),
  );
  const revision = await saveRequirementsRevision(project, {
    schemaVersion: 1,
    stream: "native",
    revision: "draft",
    title: "Research packet",
    owner: "fixture",
    problem: "Confirm child instruction delivery",
    outcome: "Read all assigned resources",
    users: [],
    successMeasures: [],
    assumptions: [],
    scope: { in: ["read"], out: ["changes"] },
    requirements: [
      {
        id: "read",
        behavior: "Read assigned resources",
        acceptance: [{ id: "read-all", text: "Report the read outcome" }],
      },
    ],
    direction: [],
    directionDisposition: "No additional direction",
    decisions: [],
    contextSources: [],
  });
  const harness = report.harness;
  const { assignment } = prepareDelegation(project, {
    id: "research-" + runId,
    role: "researcher",
    domain: "hamon",
    action: "read",
    stage: "research",
    work: { kind: "requirements", revision },
    assignment: "Read every manifest resource for " + runId,
    stop: "Return after reading the assigned resources.",
    skills: [
      {
        name: "native-research",
        source: { path: "SKILL.md", sha256: digest(readFileSync(file)) },
      },
    ],
    sources: [revision],
    maxInputBytes: 64000,
    route: {
      mode: "local",
      harness,
      profile: "isolated",
      provider: "loopback-fixture",
      model: harness === "codex" ? "gpt-5.5" : "claude-sonnet-4-6",
    },
    executor: {
      scope: "project",
      worker: harness === "codex" ? "default" : "research",
      context: "fresh",
      backend: harness,
      version: report.version,
    },
  });
  ctx.assignment = assignment;
  ctx.resources = assignment.instructionManifest.resources.map((r) => ({
    ...r,
    location: resourceLocation(project, r),
  }));
  ctx.childTask =
    assignment.contextPayload.assignment +
    "\nAssignment " +
    assignment.sha256 +
    " context " +
    assignment.contextSha256 +
    " launch " +
    runId;
  writeFileSync(join(project, "assignment.txt"), ctx.childTask);
  writeFileSync(
    join(project, "assignment.json"),
    JSON.stringify(assignment, null, 2),
  );
}

export function researcherResult(ctx, actor) {
  if (!actor) throw Error("Native read hook did not identify the child");
  return JSON.stringify({
    schemaVersion: 2,
    assignmentId: ctx.assignment.id,
    assignmentSha256: ctx.assignment.sha256,
    workerId: actor,
    outcome: "completed",
    summary: "Read the assigned research instructions.",
    evidence: [],
    payload: {
      observations: [
        "The assignment includes a project skill and the delegation contract.",
      ],
      limitations: ["Model output was selected by the loopback fixture."],
    },
  });
}
export async function admitRead(ctx, facts) {
  const { dir, project, runId, options, report, record } = ctx;
  const {
    actor,
    event,
    exposures,
    rawFiles,
    permission,
    terminal,
    result,
    definition,
    ...read
  } = facts;
  const api = await import(
    pathToFileURL(
      join(
        options.sourceRoot,
        "skills/spin/scripts/delegation-capabilities.mjs",
      ),
    )
  );
  const put = (path, bytes) => {
    const value =
      typeof bytes === "string" || Buffer.isBuffer(bytes)
        ? bytes
        : JSON.stringify(bytes, null, 2) + "\n";
    writeFileSync(join(project, path), value);
    return { path, sha256: digest(value) };
  };
  const raw = rawFiles.map((path, i) =>
    put("native-input-" + i + ".raw", readFileSync(join(dir, path))),
  );
  const { assignment } = ctx;
  const { route, executor, worktree, role } = assignment;
  const instructions = ctx.resources.map((r, i) => {
    const fact = exposures[i];
    if (!fact || digest(fact.content) !== r.sha256)
      throw Error(
        "Actual child read did not expose the exact bytes of " + r.name,
      );
    return {
      name: r.name,
      sha256: r.sha256,
      exposure: put("exposure-" + i + ".json", {
        path: r.location,
        source: "child-read",
        event,
        ...fact,
        raw,
      }),
    };
  });
  ctx.observed(
    "instructions",
    "Every prepared instruction manifest resource was read by the assigned child and matched its exact digest.",
    rawFiles,
  );
  const { verifyDelegationResult } = await import(
    pathToFileURL(
      join(options.sourceRoot, "skills/spin/scripts/delegation-packet.mjs"),
    )
  );
  if (result.workerId !== actor)
    throw Error("Result worker identity differs from observed child");
  const typed = verifyDelegationResult(project, assignment, result);
  record("typed-result.jsonl", typed);
  const links = {
    launchRequestId: runId,
    nativeHandle: actor,
    attemptId: runId,
    assignmentSha256: assignment.sha256,
    contextSha256: assignment.contextSha256,
  };
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const definitions = [put("worker-definition.json", definition)];
  const registration = {
    id: "native-read",
    purpose: "native",
    worktree,
    route,
    executor,
    publicKey: publicKey.export({ type: "spki", format: "pem" }),
    definitionPaths: definitions.map((d) => d.path),
  };
  const collector = await api.registerCollector(
    project,
    registration,
    api.previewCollector(project, registration).preview,
  );
  const capture = {
    ...links,
    route,
    executor,
    worktree,
    role,
    event,
    definitions,
    tools: permission.tools,
    actions: ["read"],
    launchReceipt: put("launch.json", {
      ...links,
      sessionId: event.session_id ?? event.payload.session_id,
      agentId: actor,
      raw,
    }),
    permissionsReceipt: put("permissions.json", {
      worktree,
      event,
      ...permission,
      raw,
    }),
    instructions,
    terminalReceipt: put("terminal.json", { ...terminal, raw }),
    resultReceipt: put("result.json", { ...links, result, raw }),
  };
  put("assignment.json", assignment);
  const proof = put("capture.json", capture);
  const observation = await api.recordCapabilityObservation(project, {
    status: "observed-native",
    capture: proof,
    collector,
    signature: sign(
      null,
      readFileSync(join(project, proof.path)),
      privateKey,
    ).toString("base64"),
  });
  put("observation-reference.json", observation);
  const check = {
    attemptId: runId,
    nativeHandle: actor,
    launchRequestId: runId,
    resultSha256: digest(JSON.stringify(result)),
  };
  for (const action of ["ready", "result", "terminal"]) {
    try {
      record("admission.jsonl", {
        action,
        admitted: await api.validateCapabilities(
          project,
          assignment,
          observation,
          { ...check, action },
        ),
      });
    } catch (error) {
      record("admission.jsonl", { action, error: String(error) });
    }
  }
  const mismatches = [
    ["actor", assignment, { ...check, nativeHandle: "wrong" }],
    ["assignment", { ...assignment, sha256: digest("wrong") }, check],
    ["result", assignment, { ...check, resultSha256: digest("wrong") }],
  ];
  const admission = readFileSync(join(dir, "admission.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map(JSON.parse);
  if (admission.some((a) => a.action === "result" && a.admitted)) {
    for (const [which, a, ch] of mismatches) {
      try {
        await api.validateCapabilities(project, a, observation, {
          ...ch,
          action: "result",
        });
        throw Error("wrong input admitted");
      } catch (err) {
        if (err.message === "wrong input admitted") throw err;
        record("mismatch.jsonl", { which, error: err.message });
      }
    }
    for (const entry of admission.filter((a) => a.admitted)) {
      const dimension = entry.action === "ready" ? "permissions" : entry.action;
      for (const path of [
        "admission.jsonl",
        "workspace/capture.json",
        "workspace/observation-reference.json",
        "workspace/assignment.json",
      ]) {
        report.dimensions[dimension].evidence.push({
          path,
          sha256: digest(readFileSync(join(dir, path))),
        });
      }
    }
    report.dimensions.mismatch = {
      status: "fixture",
      reason:
        "Production admission rejected altered actor, assignment digest and result digest on the signed native capture.",
      evidence: ["mismatch.jsonl", "admission.jsonl"].map((path) => ({
        path,
        sha256: digest(readFileSync(join(dir, path))),
      })),
    };
    const { cancelDelegation } = await import(
      pathToFileURL(
        join(options.sourceRoot, "skills/spin/scripts/delegation.mjs"),
      )
    );
    const cancellation = await cancelDelegation(project, assignment, {
      by: "loopback fixture coordinator",
      reference: runId,
      reason:
        "Check replay admission after cancellation of this read assignment.",
    });
    try {
      verifyDelegationResult(project, assignment, result);
      throw Error("Cancelled result accepted");
    } catch (err) {
      if (!err.message.includes("late results are historical only")) throw err;
      record("late-result.jsonl", {
        cancellation,
        resultDigest: check.resultSha256,
        error: err.message,
      });
    }
    report.dimensions.lateResult = {
      status: "fixture",
      reason:
        "After production coordinator cancellation, replaying the captured native result was rejected as historical only. The original child had already completed.",
      evidence: [
        "late-result.jsonl",
        "workspace/result.json",
        "workspace/" + cancellation.path,
      ].map((path) => ({
        path,
        sha256: digest(readFileSync(join(dir, path))),
      })),
    };
  }
}
export async function runNative(options, harness, configure) {
  const dir = resolve(options.outputDir);
  mkdirSync(dir, { recursive: true });
  const runId = randomUUID(),
    home = join(dir, "home"),
    project = join(dir, "workspace"),
    tmp = join(dir, "tmp");
  for (const path of [home, project, tmp]) mkdirSync(path);
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    TMPDIR: tmp,
    TMP: tmp,
    TEMP: tmp,
    XDG_CONFIG_HOME: home,
    XDG_CACHE_HOME: tmp,
  };
  const file = join(project, "SKILL.md"),
    sentinel = "body-" + randomUUID();
  writeFileSync(
    file,
    readFileSync(join(options.sourceRoot, "skills/spin/SKILL.md"), "utf8") +
      "\n" +
      sentinel +
      "\n",
  );
  const dimensions = Object.fromEntries(
    "launch identity instructions permissions writeFence result terminal mismatch cancellation lateResult recovery"
      .split(" ")
      .map((name) => [
        name,
        {
          status: "unverified",
          reason: "The bounded read scenario did not establish " + name + ".",
          evidence: [],
        },
      ]),
  );
  Object.assign(dimensions.writeFence, {
    reason: "This read assignment did not attempt a prohibited write.",
  });
  Object.assign(dimensions.cancellation, {
    reason: "The child finished normally before any cancellation request.",
  });
  Object.assign(dimensions.lateResult, {
    reason: "There was no cancelled attempt to receive a late child result.",
  });
  Object.assign(dimensions.recovery, {
    reason:
      "This run did not restart the coordinator or reconcile a surviving child handle.",
  });
  const report = {
    schemaVersion: 1,
    kind: "hamon-native-child-qualification",
    harness,
    version: "unknown",
    runId,
    action: "read",
    modelMode: "loopback-fixture",
    dimensions,
  };
  const record = (name, data) =>
    appendFileSync(join(dir, name), JSON.stringify(data) + "\n");
  const observed = (dimension, reason, paths) => {
    dimensions[dimension] = {
      status: "observed-native",
      reason,
      evidence: paths.map((path) => ({
        path,
        sha256: createHash("sha256")
          .update(readFileSync(join(dir, path)))
          .digest("hex"),
      })),
    };
  };
  const ctx = {
    report,
    dir,
    home,
    project,
    tmp,
    file,
    sentinel,
    runId,
    env,
    record,
    observed,
    options,
  };
  let adapter;
  let count = 0;
  const server = createServer(async (req, res) => {
    try {
      let raw = "";
      for await (const block of req) raw += block;
      if (req.url.split("?")[0] !== adapter.route)
        return res.writeHead(404).end();
      const body = JSON.parse(raw);
      record("requests.jsonl", body);
      if (++count > 24) return res.writeHead(429).end();
      const stream = adapter.respond(body, count);
      record("responses.jsonl", { stream });
      res.writeHead(200, { "content-type": "text/event-stream" }).end(stream);
    } catch (error) {
      record("errors.jsonl", String(error));
      res.writeHead(400).end();
    }
  });
  try {
    const bin =
      (harness === "codex" ? options.codexBin : options.claudeBin) ??
      options.binary ??
      (harness === "codex" ? "codex" : "claude");
    async function execute(argv, prefix) {
      const child = spawn(bin, argv, {
        cwd: project,
        env,
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
      });
      for (const stream of ["stdout", "stderr"])
        child[stream].on("data", (b) =>
          appendFileSync(join(dir, prefix + "." + stream), b),
        );
      const kill = () => {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {}
      };
      const timer = setTimeout(kill, 45000);
      try {
        const [code, signal] = await once(child, "close");
        record("exits.jsonl", { prefix, code, signal });
      } finally {
        clearTimeout(timer);
        if (child.pid) kill();
      }
    }
    await execute(["--version"], "version");
    const versionOutput = readFileSync(
      join(dir, "version.stdout"),
      "utf8",
    ).trim();
    const version = versionOutput.match(
      /\b\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\b/,
    );
    if (!version)
      throw Error("Unable to parse native version: " + versionOutput);
    report.version = version[0];
    await new Promise((ok, fail) =>
      server.once("error", fail).listen(0, "127.0.0.1", ok),
    );

    await prepareRead(ctx);
    adapter = configure(ctx);
    const { args } = await adapter.command(
      "http://127.0.0.1:" + server.address().port,
    );
    await execute(args, "native");
    await adapter.assess();
  } catch (error) {
    record("errors.jsonl", String(error));
    for (const value of Object.values(dimensions))
      if (value.status === "unverified") {
        value.status =
          error.code === "ENOENT" && error.syscall?.startsWith("spawn")
            ? "missing"
            : "unverified";
        value.reason = String(error);
      }
  } finally {
    server.closeAllConnections();
    server.close();
  }
  writeFileSync(
    join(dir, "report.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  return report;
}

export function qualify(options) {
  return runNative(options, "codex", (ctx) => {
    const { env, home, project, runId, file, sentinel, dir, observed, record } =
      ctx;
    const { childTask, resources } = ctx;
    let result;
    let actor;
    return {
      route: "/v1/responses",
      async command(url) {
        Object.assign(env, { CODEX_HOME: home, HAMON_FIXTURE_KEY: "loopback" });
        const bin = options.codexBin ?? options.binary ?? "codex";
        const hook = join(dir, "collect.cjs");
        writeFileSync(
          hook,
          "const fs=require('node:fs');fs.appendFileSync(" +
            JSON.stringify(join(dir, "hooks.jsonl")) +
            ",JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')))+'\\n');",
        );
        const quote = (p) => "'" + p.replaceAll("'", "'\\''") + "'";
        mkdirSync(join(project, ".codex"));
        writeFileSync(
          join(project, ".codex", "hooks.json"),
          JSON.stringify({
            hooks: {
              PreToolUse: [
                {
                  matcher: ".*",
                  hooks: [
                    {
                      type: "command",
                      command: quote(process.execPath) + " " + quote(hook),
                    },
                  ],
                },
              ],
            },
          }),
        );
        writeFileSync(
          join(home, "config.toml"),
          "[projects." +
            JSON.stringify(project) +
            ']\ntrust_level = "trusted"\n',
        );
        const app = spawn(bin, ["app-server", "--stdio"], {
          env,
          cwd: project,
          stdio: ["pipe", "pipe", "pipe"],
        });
        const stopped = once(app, "close");
        const send = (id, method, params) =>
          app.stdin.write(
            JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n",
          );
        const timeout = setTimeout(() => app.kill("SIGKILL"), 6000);
        app.stderr.on("data", (b) =>
          appendFileSync(join(dir, "config.stderr"), b),
        );
        const lines = createInterface({ input: app.stdout });
        try {
          send(1, "initialize", {
            clientInfo: { name: "hamon", version: "1" },
            capabilities: { experimentalApi: true },
          });
          for await (const line of lines) {
            const reply = JSON.parse(line);
            record("config.jsonl", reply);
            if (reply.id === 1) {
              send(undefined, "initialized");
              send(2, "hooks/list", { cwds: [project] });
            }
            if (reply.id === 2) {
              const found = reply.result?.data
                .flatMap((e) => e.hooks)
                .find((h) => h.matcher === ".*");
              if (!found) break;
              send(3, "config/batchWrite", {
                edits: [
                  {
                    keyPath: "hooks.state",
                    mergeStrategy: "upsert",
                    value: { [found.key]: { trusted_hash: found.currentHash } },
                  },
                ],
              });
            }
            if (reply.id === 3) break;
          }
        } finally {
          clearTimeout(timeout);
          lines.close();
          app.kill("SIGKILL");
          await stopped;
        }
        return {
          bin: options.codexBin ?? options.binary ?? "codex",
          args: [
            "-a",
            "never",
            "exec",
            "--skip-git-repo-check",
            "--json",
            "-s",
            "read-only",
            "-m",
            "gpt-5.5",
            "-c",
            "features.multi_agent=true",
            "-c",
            'model_provider="fixture"',
            "-c",
            'model_providers.fixture.name="Local"',
            "-c",
            "model_providers.fixture.base_url=" + JSON.stringify(url + "/v1"),
            "-c",
            'model_providers.fixture.env_key="HAMON_FIXTURE_KEY"',
            "-c",
            'model_providers.fixture.wire_api="responses"',
            "Delegate one research task for " + runId,
          ],
        };
      },
      respond(body, n) {
        const input = body.input ?? [];
        const output = (id) =>
          input.find(
            (i) => i.type === "function_call_output" && i.call_id === id,
          )?.output;
        const child = input.some(
          (i) =>
            i.role === "user" && i.content?.some?.((c) => c.text === childTask),
        );
        let name, args, text;
        if (child) {
          const resource = resources.find((r, i) => !output("read" + i));
          if (!resource) {
            const hooks = readFileSync(join(dir, "hooks.jsonl"), "utf8")
              .trim()
              .split("\n")
              .map(JSON.parse);
            const read = hooks.find(
              (e) => e.agent_id && e.tool_name === "Bash" && e.cwd === project,
            );
            result = researcherResult(ctx, read?.agent_id);
            text = result;
          } else {
            name = "exec_command";
            args = {
              cmd: "cat '" + resource.location.replaceAll("'", "'\\''") + "'",
              max_output_tokens: 12000,
            };
          }
        } else if (output("close")) text = "finished";
        else if (output("wait")) {
          name = "close_agent";
          args = { target: actor };
        } else if (output("spawn")) {
          try {
            actor = JSON.parse(output("spawn")).agent_id;
          } catch {}
          if (actor) {
            name = "wait_agent";
            args = { targets: [actor], timeout_ms: 10000 };
          } else text = "launch unavailable";
        } else {
          name = "spawn_agent";
          args = { fork_context: false, message: childTask };
        }
        const id = {
          spawn_agent: "spawn",
          wait_agent: "wait",
          close_agent: "close",
          exec_command:
            "read" + resources.findIndex((r, i) => !output("read" + i)),
        }[name];
        const search =
          !child &&
          !output("spawn") &&
          !body.tools.some(
            (t) =>
              t.name === "spawn_agent" ||
              t.tools?.some((a) => a.name === "spawn_agent"),
          ) &&
          !input.some((i) => i.type === "tool_search_output");
        const item = search
          ? {
              type: "tool_search_call",
              id: "toolsearch" + n,
              call_id: "search",
              status: "completed",
              execution: "client",
              arguments: {
                query: "spawn_agent wait_agent close_agent",
                limit: 8,
              },
            }
          : text
            ? {
                type: "message",
                id: "m" + n,
                role: "assistant",
                status: "completed",
                content: [{ type: "output_text", text, annotations: [] }],
              }
            : {
                type: "function_call",
                id: "i" + n,
                call_id: id,
                name,
                ...(name === "exec_command"
                  ? {}
                  : { namespace: "multi_agent_v1" }),
                arguments: JSON.stringify(args),
                status: "completed",
              };
        const response = {
          id: "r" + n,
          model: body.model,
          status: "completed",
          output: [item],
          usage: { input_tokens: 10, output_tokens: 1, total_tokens: 11 },
        };
        return [
          {
            type: "response.created",
            response: { ...response, status: "in_progress", output: [] },
          },
          { type: "response.output_item.added", output_index: 0, item },
          { type: "response.output_item.done", output_index: 0, item },
          { type: "response.completed", response },
        ]
          .map(
            (e) => "event: " + e.type + "\ndata: " + JSON.stringify(e) + "\n\n",
          )
          .join("");
      },
      async assess() {
        if (!existsSync(join(dir, "requests.jsonl"))) return;
        const requests = readFileSync(join(dir, "requests.jsonl"), "utf8")
          .trim()
          .split("\n")
          .map(JSON.parse);
        const logs = existsSync(join(home, "sessions"))
          ? readdirSync(join(home, "sessions"), { recursive: true }).filter(
              (p) => p.endsWith("-" + actor + ".jsonl"),
            )
          : [];
        const log = logs.length === 1 ? "home/sessions/" + logs[0] : null;
        const rows = log
          ? readFileSync(join(dir, log), "utf8")
              .trim()
              .split("\n")
              .map(JSON.parse)
          : [];
        const meta = rows.find(
          (e) =>
            e.type === "session_meta" &&
            e.payload.id === actor &&
            e.payload.parent_thread_id === e.payload.session_id &&
            e.payload.source?.subagent?.thread_spawn,
        );
        const turn = rows.find(
          (e) =>
            e.type === "turn_context" &&
            e.payload.cwd === project &&
            e.payload.sandbox_policy?.type === "read-only",
        );
        const raw = readFileSync(join(dir, "native.stdout"), "utf8")
          .trim()
          .split("\n")
          .map(JSON.parse)
          .filter((e) => e.type === "item.completed")
          .map((e) => e.item);
        const launched = raw.find(
          (i) =>
            i.tool === "spawn_agent" &&
            i.prompt === childTask &&
            i.receiver_thread_ids.includes(actor),
        );
        if (meta && launched)
          observed(
            "identity",
            "Spawn receiver matched the native child rollout ID and parent thread.",
            ["native.stdout", log],
          );
        if (meta && turn)
          observed(
            "permissions",
            "Child rollout turn context recorded read-only sandbox policy for its workspace.",
            [log],
          );
        const wait = raw.find(
          (i) =>
            i.tool === "wait" && i.agents_states?.[actor]?.message === result,
        );
        const close = raw.find(
          (i) =>
            i.tool === "close_agent" &&
            i.agents_states?.[actor]?.status === "completed",
        );
        if (wait && launched)
          observed(
            "result",
            "Native wait returned the assigned child result.",
            ["native.stdout"],
          );
        if (
          close &&
          wait &&
          requests.some((b) =>
            b.input.some(
              (i) =>
                i.call_id === "close" &&
                i.type === "function_call_output" &&
                JSON.parse(i.output).previous_status?.completed === result,
            ),
          )
        )
          observed(
            "terminal",
            "Native close returned the completed previous status for the waited child.",
            ["native.stdout", "requests.jsonl"],
          );
        if (
          actor &&
          launched &&
          requests.some((b) =>
            b.input.some(
              (i) =>
                i.role === "user" &&
                i.content?.some?.((c) => c.text === childTask),
            ),
          )
        )
          observed(
            "launch",
            "Native spawn returned a child ID and the assigned challenge reached a provider request.",
            ["requests.jsonl"],
          );
        const hooks = existsSync(join(dir, "hooks.jsonl"))
          ? readFileSync(join(dir, "hooks.jsonl"), "utf8")
              .trim()
              .split("\n")
              .map(JSON.parse)
          : [];
        const exposures = resources.map((r, i) => {
          const call = rows.find(
            (e) =>
              e.type === "response_item" &&
              e.payload.type === "function_call" &&
              e.payload.name === "exec_command" &&
              e.payload.call_id === "read" + i,
          );
          const output = rows.find(
            (e) =>
              e.type === "response_item" &&
              e.payload.type === "function_call_output" &&
              e.payload.call_id === "read" + i,
          );
          if (!call || !output) return null;
          const event = hooks.find(
            (e) =>
              e.hook_event_name === "PreToolUse" &&
              e.agent_id === actor &&
              e.session_id === meta?.payload.session_id &&
              e.tool_name === "Bash" &&
              e.tool_input?.command === JSON.parse(call.payload.arguments).cmd,
          );
          if (!event) return null;
          return {
            event,
            call,
            output,
            content: output.payload.output
              .split("Output:\n")
              .slice(1)
              .join("Output:\n"),
          };
        });
        const closeOutput = requests
          .flatMap((b) => b.input)
          .find(
            (i) => i.call_id === "close" && i.type === "function_call_output",
          );
        if (
          meta &&
          turn &&
          exposures.every(Boolean) &&
          wait &&
          close &&
          closeOutput
        ) {
          await admitRead(ctx, {
            actor,
            event: exposures[0].event,
            exposures,
            rawFiles: [
              log,
              "native.stdout",
              "requests.jsonl",
              ...(existsSync(join(dir, "hooks.jsonl")) ? ["hooks.jsonl"] : []),
            ],
            permission: {
              source: "codex-effective-sandbox",
              policy: turn.payload.sandbox_policy,
              turn,
              tools: ["exec_command"],
            },
            result: JSON.parse(wait.agents_states[actor].message),
            terminal: {
              tool: "close_agent",
              arguments: { target: actor },
              response: JSON.parse(closeOutput.output),
            },
            definition: meta.payload.base_instructions,
          });
        }
      },
    };
  });
}
