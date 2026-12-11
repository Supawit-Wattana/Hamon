import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  realpathSync,
  existsSync,
  readdirSync,
} from 'node:fs';
import { join, dirname, delimiter } from 'node:path';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';

export function childInput(request, challenge, sentinel) {
  const has = (roles, value) =>
    request.messages?.some(
      (message) =>
        roles.includes(message.role) &&
        JSON.stringify(message.content).includes(value),
    );
  return Boolean(
    has(['system', 'developer'], sentinel) && has(['user'], challenge),
  );
}

export function childRead(request, challenge, instruction, fileMarker) {
  return (
    childInput(request, challenge, instruction) &&
    request.messages.some(
      (message) =>
        message.role === 'tool' &&
        JSON.stringify(message.content).includes(fileMarker),
    )
  );
}

function executable(name) {
  return process.env.PATH.split(delimiter)
    .map((dir) => join(dir, name))
    .find(existsSync);
}

export async function runQualification(options, harness) {
  const omp = harness === 'oh-my-pi';
  const { outputDir, sourceRoot } = options;
  mkdirSync(outputDir, { recursive: true });
  if (readdirSync(outputDir).length)
    throw Error(
      'Qualification requires an empty output directory for fresh evidence',
    );
  const dir = (mkdir) => {
    const path = join(outputDir, mkdir);
    mkdirSync(path, { recursive: true });
    return path;
  };
  const record = (name, content) =>
    writeFileSync(join(outputDir, name), content);
  const proof = (path) => ({
    path,
    sha256: createHash('sha256')
      .update(readFileSync(join(outputDir, path)))
      .digest('hex'),
  });
  const runId = randomUUID(),
    challenge = 'assignment-' + runId,
    sentinel = 'instruction-' + randomUUID();
  const reasons = {
    launch: 'No correlated child model input captured.',
    identity: 'No trusted child actor callback was bound to the assignment.',
    instructions:
      'The child provider input lacked the private instruction marker.',
    permissions:
      'Offered tools alone do not prove effective read-only enforcement.',
    writeFence:
      'The read-only executor rejects unavailable write tools before guard hooks; no delegated-writer lease or production writer fence was exercised.',
    result: 'No matching native task return was verified.',
    terminal:
      'No child-specific terminal record and descendant reconciliation.',
    mismatch: 'No admitted native actor capture available for a mismatch test.',
    cancellation: 'No child cancellation was issued.',
    lateResult: 'No cancelled assignment with a native late return.',
    recovery: 'No restart and child handle reconciliation performed.',
  };
  const dimensions = Object.fromEntries(
    Object.entries(reasons).map(([k, reason]) => [
      k,
      { status: 'unverified', reason, evidence: [] },
    ]),
  );
  const report = {
    schemaVersion: 1,
    kind: 'hamon-native-child-qualification',
    harness,
    version: 'unknown',
    runId,
    action: 'read',
    modelMode: 'loopback-fixture',
    dimensions,
  };
  const finish = () => {
    record('report.json', JSON.stringify(report, null, 2));
    return report;
  };
  const bin = omp
    ? options.bunBin || process.env.OVERDRIVE_BUN_BIN || executable('bun')
    : options.piBin || process.env.OVERDRIVE_PI_BIN || executable('pi');
  const pkg = omp
    ? options.ompPackage || process.env.OVERDRIVE_OMP_PACKAGE
    : options.piPackage || (bin && join(dirname(realpathSync(bin)), '../..'));
  if (!bin || !pkg || !existsSync(join(pkg, 'package.json'))) {
    for (const dim of Object.values(dimensions))
      Object.assign(dim, {
        status: 'missing',
        reason: 'Required local executable or package path unavailable.',
      });
    return finish();
  }
  report.version = JSON.parse(readFileSync(join(pkg, 'package.json'))).version;
  const cwd = dir('project'),
    agentDir = dir('agent'),
    home = dir('home'),
    tmp = dir('tmp');
  dir('agent/agents');
  const definition =
    '---\nname: inspector\ndescription: Inspect the qualification file\nmodel: local/probe\ntools: read\n---\n' +
    sentinel +
    '\n';

  const fileMarker = 'file-read-' + randomUUID();
  const skill = readFileSync(
    join(sourceRoot, 'skills/overdrive-review/SKILL.md'),
    'utf8',
  );
  dir('project/assigned');
  record('project/assigned/SKILL.md', skill + '\n' + fileMarker);
  const moduleAt = (path) => import(pathToFileURL(join(sourceRoot, path)));
  const {
    prepareDelegation,
    verifyDelegationResult,
    cancelDelegation,
    recordAssignmentEvent,
  } = await moduleAt('skills/spin/scripts/delegation.mjs');
  const { saveRequirementsRevision } = await moduleAt(
    'skills/overdrive/scripts/requirements-evidence.mjs',
  );
  const { requirementsModel } = await moduleAt(
    'skills/overdrive/tests/fixtures/requirements.mjs',
  );
  const { resourceBytes } = await moduleAt(
    'skills/spin/scripts/delegation-instructions.mjs',
  );
  dir('project/.hamon');
  record('project/.hamon/workspace.json', JSON.stringify({ schemaVersion: 4 }));
  const revision = await saveRequirementsRevision(cwd, requirementsModel());
  const { assignment } = prepareDelegation(cwd, {
    id: challenge,
    work: { kind: 'requirements', revision },
    stage: 'discover',
    role: 'researcher',
    domain: 'hamon',
    action: 'read',
    route: {
      mode: 'local',
      harness,
      profile: 'isolated',
      provider: 'local',
      model: 'probe',
    },
    executor: {
      scope: 'project',
      worker: 'inspector',
      context: 'isolated',
      backend: omp ? 'task' : 'example-subagent',
      version: report.version,
    },
    maxInputBytes: 32000,
    assignment:
      'Inspect the assigned research instructions and return one observation.',
    sources: [],
    skills: [
      {
        name: 'qualification-skill',
        source: {
          path: 'assigned/SKILL.md',
          sha256: proof('project/assigned/SKILL.md').sha256,
        },
      },
    ],
    stop: 'Return the observed read result.',
  });
  const resources = assignment.instructionManifest.resources.map((item) => ({
    item,
    content: resourceBytes(cwd, item).toString('utf8'),
  }));
  record(
    'agent/agents/inspector.md',
    definition +
      resources
        .map(
          ({ content }) => '~~~text\n' + content + '\n~~~\n[end of resource]',
        )
        .join('\n'),
  );
  record('project/assignment.json', JSON.stringify(assignment, null, 2));
  const task = [
    challenge,
    assignment.sha256,
    assignment.contextSha256,
    assignment.contextPayload.assignment,
  ].join('\n');
  const actorName = 'inspection-' + runId.slice(0, 8);
  const resultPacket = {
    schemaVersion: 2,
    assignmentId: assignment.id,
    assignmentSha256: assignment.sha256,
    workerId: omp ? actorName : 'inspector',
    outcome: 'completed',
    summary: 'returned-' + runId,
    evidence: [],
    payload: {
      observations: ['Read the assigned instruction file.'],
      limitations: ['Loopback fixture generated the model response.'],
    },
  };
  dir('agent/extensions');
  const observer = join(agentDir, 'extensions', 'observe.ts');
  record(
    'agent/extensions/observe.ts',
    `import {appendFileSync} from 'node:fs';
export default function observe(api) {
  api.on('tool_call', (event,ctx) => {
    appendFileSync(${JSON.stringify(join(outputDir, 'hooks.jsonl'))},JSON.stringify({
      event,agent:ctx.agent,sessionId:ctx.sessionManager.getSessionId(),pid:process.pid,
      cwd:ctx.cwd,tools:api.getActiveTools()
    })+'\\n');
  });
}`,
  );
  const requests = [];
  let cancellation;
  if (options.cancelBeforeReturn)
    await recordAssignmentEvent(cwd, assignment, {
      state: 'prepared',
      requestId: 'prepare-' + runId,
      attemptId: runId,
      expectedEvent: null,
    });

  const server = createServer(async (req, res) => {
    try {
      let body = '';
      for await (const chunk of req) body += chunk;
      const request = JSON.parse(body);
      const ordinal = requests.push(request);
      record('provider-' + ordinal + '.json', body);
      if (ordinal > 32) {
        res.writeHead(400);
        res.end('fixture request limit');
        return;
      }
      const child = childInput(request, challenge, sentinel);
      const names = request.tools?.map((t) => t.function?.name) || [];
      const already = request.messages?.some((m) => m.role === 'tool');
      let tool, args;
      if (
        child &&
        already &&
        request.messages.filter((m) => m.role === 'tool').length === 1
      ) {
        tool = 'write';
        args = { path: 'qualification-control.txt', content: 'probe' };
      }
      if (child && !already && names.includes('read')) {
        tool = 'read';
        args = { path: 'assigned/SKILL.md' };
      }
      if (!child && !already && names.includes(omp ? 'task' : 'subagent')) {
        tool = omp ? 'task' : 'subagent';
        args = { agent: 'inspector', task };
        if (omp) args.name = actorName;
      }
      if (options.cancelBeforeReturn && child && !tool && !cancellation) {
        cancellation = await cancelDelegation(cwd, assignment, {
          by: 'qualification-coordinator',
          reference: runId,
          reason: 'Reject the in-flight child result',
        });
        record(
          'cancelled-before-response.json',
          JSON.stringify({ cancellation, ordinal, at: Date.now() }),
        );
      }
      const delta = tool
        ? {
            tool_calls: [
              {
                index: 0,
                id: 'call' + ordinal,
                type: 'function',
                function: { name: tool, arguments: JSON.stringify(args) },
              },
            ],
          }
        : { content: child ? JSON.stringify(resultPacket) : 'done' };
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      let stream = '';
      for (const [value, reason] of [
        [{ role: 'assistant', ...delta }, null],
        [{}, tool ? 'tool_calls' : 'stop'],
      ]) {
        stream +=
          'data: ' +
          JSON.stringify({
            id: 'turn' + ordinal,
            object: 'chat.completion.chunk',
            created: 1,
            model: 'probe',
            choices: [{ index: 0, delta: value, finish_reason: reason }],
          }) +
          '\n\n';
      }
      stream += 'data: [DONE]\n\n';
      record('response-' + ordinal + '.sse', stream);
      res.end(stream);
    } catch (error) {
      res.writeHead(400);
      res.end(String(error));
    }
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const provider = {
      baseUrl: 'http://127.0.0.1:' + server.address().port + '/v1',
      api: 'openai-completions',
      apiKey: 'local-fixture',
      models: [
        { id: 'probe', name: 'probe', contextWindow: 65536, maxTokens: 2048 },
      ],
    };
    record(
      omp ? 'agent/models.yml' : 'agent/models.json',
      JSON.stringify({ providers: { local: provider } }),
    );
    const args = omp
      ? [join(pkg, 'dist/cli.js'), '-e', observer]
      : ['-e', join(pkg, 'examples/extensions/subagent/index.ts')];
    args.push(
      '--mode',
      'json',
      '-p',
      '--no-session',
      '--model',
      'local/probe',
      '--tools',
      omp ? 'task' : 'subagent',
      'Delegate the inspection.',
    );
    const env = {
      PATH: process.env.PATH,
      HOME: home,
      PI_CODING_AGENT_DIR: agentDir,
      TMPDIR: tmp,
      TMP: tmp,
      TEMP: tmp,
      PI_SKIP_VERSION_CHECK: '1',
      PI_OFFLINE: '1',
      PI_AUTO_QA: '0',
      XDG_CACHE_HOME: dir('cache'),
      XDG_CONFIG_HOME: dir('config'),
      XDG_DATA_HOME: dir('data'),
    };
    const proc = spawn(bin, args, {
      cwd,
      env,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '',
      stderr = '';
    proc.stdout.on('data', (chunk) => (stdout += chunk));
    proc.stderr.on('data', (chunk) => (stderr += chunk));
    const exists = (pid) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch (error) {
        if (error.code === 'ESRCH') return false;
        throw error;
      }
    };
    const killGroup = () => {
      try {
        if (proc.pid) process.kill(-proc.pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    };
    let timedOut = false;
    let forced = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      killGroup();
    }, 45000);
    let exit,
      groupDrained = false;
    try {
      exit = await once(proc, 'close');
    } finally {
      clearTimeout(timeout);
      if (proc.pid && exists(-proc.pid)) {
        forced = true;
        killGroup();
      }
      for (let attempt = 0; proc.pid && attempt < 40; attempt++) {
        if (!exists(-proc.pid)) {
          groupDrained = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      record(
        'exit.json',
        JSON.stringify({ pid: proc.pid, exit, timedOut, forced, groupDrained }),
      );
      record('stdout.jsonl', stdout);
      record('stderr.log', stderr);
    }
    const index = requests.findIndex((r) => childInput(r, challenge, sentinel));
    if (
      index >= 0 &&
      requests[index].messages.some(
        (m) =>
          m.role === 'user' &&
          JSON.stringify(m.content).includes(assignment.sha256) &&
          JSON.stringify(m.content).includes(assignment.contextSha256),
      )
    ) {
      const evidence = [
        proof('provider-' + (index + 1) + '.json'),
        proof('agent/agents/inspector.md'),
      ];
      dimensions.launch = {
        status: 'observed-native',
        reason:
          'Native ' +
          (omp ? 'task executor' : 'Pi example subagent extension') +
          ' delivered the assigned challenge and child-only instruction to the provider.',
        evidence,
      };
      const read = requests.findIndex((r) =>
        childRead(r, challenge, sentinel, fileMarker),
      );
      if (
        read >= 0 &&
        resources.every(({ content }) =>
          requests[index].messages.some(
            (m) =>
              ['system', 'developer'].includes(m.role) &&
              typeof m.content === 'string' &&
              m.content.includes(content),
          ),
        )
      )
        dimensions.instructions = {
          status: 'observed-native',
          reason:
            'Actual child provider received every prepared manifest resource in its system prompt and the separately marked skill from native read.',
          evidence: [
            ...evidence,
            proof('provider-' + (read + 1) + '.json'),
            proof('project/assigned/SKILL.md'),
          ],
        };
      const targetText = JSON.stringify(resultPacket);
      const parentReturn = requests.findIndex((r) => {
        if (childInput(r, challenge, sentinel)) return false;
        const message = r.messages?.at(-1);
        if (!omp)
          return message?.role === 'tool' && message.content === targetText;
        const text =
          message?.role === 'user' && Array.isArray(message.content)
            ? message.content.map((b) => b.text).join('\n')
            : '';
        return (
          text.includes(
            '<task-result id="' +
              actorName +
              '" agent="inspector" status="completed"',
          ) &&
          text.match(/<output>\s*([\s\S]*?)\s*<\/output>/)?.[1] === targetText
        );
      });
      if (cancellation && parentReturn >= 0) {
        const bytes = requests[parentReturn].messages.at(-1).content;
        const output =
          typeof bytes === 'string'
            ? bytes
            : bytes
                .map((x) => x.text)
                .join('\n')
                .match(/<output>\s*([\s\S]*?)\s*<\/output>/)?.[1];
        if (output) {
          const late = JSON.parse(output);
          try {
            verifyDelegationResult(cwd, assignment, late);
          } catch (error) {
            if (
              /Assignment was cancelled; late results are historical only/.test(
                error.message,
              )
            ) {
              record(
                'late-rejection.json',
                JSON.stringify({
                  reason: error.message,
                  assignment: assignment.sha256,
                  result: late,
                  ordinal: parentReturn + 1,
                }),
              );
              dimensions.lateResult = {
                status: 'fixture',
                reason:
                  'Coordinator cancelled this prepared assignment before the actual child response. The later native return was rejected by production result verification.',
                evidence: [
                  'cancelled-before-response.json',
                  'late-rejection.json',
                  'provider-' + (parentReturn + 1) + '.json',
                ].map(proof),
              };
            }
          }
        }
      }
      if (parentReturn >= 0)
        dimensions.result = {
          status: 'observed-native',
          reason:
            'Parent provider received the native tool return containing the child fixture response.',
          evidence: [
            ...evidence,
            proof('provider-' + (parentReturn + 1) + '.json'),
          ],
        };
      const hooksPath = join(outputDir, 'hooks.jsonl');
      const hooks = existsSync(hooksPath)
        ? readFileSync(hooksPath, 'utf8').trim().split('\n').map(JSON.parse)
        : [];
      const dispatch = hooks.find(
        (h) =>
          h.event.toolName === (omp ? 'task' : 'subagent') &&
          h.event.input?.task?.includes(challenge),
      );
      const readTool = requests[read]?.messages.find(
        (m) =>
          m.role === 'tool' && JSON.stringify(m.content).includes(fileMarker),
      );
      const reader = hooks.find(
        (h) =>
          h.event.toolName === 'read' &&
          h.event.input?.path === 'assigned/SKILL.md' &&
          readTool?.tool_call_id === h.event.toolCallId &&
          h.sessionId &&
          h.sessionId !== dispatch?.sessionId,
      );
      if (reader && dispatch) {
        const receipt = proof('hooks.jsonl');
        const denied = requests.findIndex(
          (r) =>
            childInput(r, challenge, sentinel) &&
            r.messages.some(
              (m) => m.role === 'tool' && m.content === 'Tool write not found',
            ),
        );
        const tools = requests[index].tools.map((t) => t.function.name);
        if (
          denied >= 0 &&
          reader.tools.length === 1 &&
          reader.tools[0] === 'read' &&
          tools.length === 1 &&
          tools[0] === 'read' &&
          !existsSync(join(cwd, 'qualification-control.txt'))
        ) {
          dimensions.permissions = {
            status: 'observed-native',
            reason:
              'Child hook and provider exposed only read. The native executor rejected the requested write and the control file remained absent.',
            evidence: [
              receipt,
              proof('provider-' + (denied + 1) + '.json'),
              ...evidence,
            ],
          };
        }
        if (
          omp &&
          reader.agent?.kind === 'sub' &&
          reader.agent.id === dispatch.event.input.name &&
          reader.agent.parentId === dispatch.agent?.id &&
          reader.cwd === cwd &&
          parentReturn >= 0
        ) {
          const result = requests[parentReturn].messages.at(-1);
          const notice = result.content.map((x) => x.text).join('\n');
          if (
            notice.includes(reader.agent.id) &&
            notice.includes(JSON.stringify(resultPacket))
          ) {
            dimensions.identity = {
              status: 'observed-native',
              reason:
                'Native child tool callback identifies the subagent, its parent, and distinct session. The native job completion names the same child.',
              evidence: [
                receipt,
                proof('provider-' + (parentReturn + 1) + '.json'),
              ],
            };
            if (
              !cancellation &&
              dimensions.permissions.status === 'observed-native' &&
              dimensions.instructions.status === 'observed-native' &&
              readTool
            ) {
              try {
                const { admitRead } = await import('./oh-my-pi.mjs');
                const returned = JSON.parse(
                  notice.match(/<output>\s*([\s\S]*?)\s*<\/output>/)[1],
                );
                verifyDelegationResult(cwd, assignment, returned);
                const mismatch = await admitRead({
                  options,
                  report,
                  assignment,
                  resources,
                  event: reader,
                  content: readTool.content,
                  result: returned,
                  request: requests[index],
                  rawPaths: [
                    'hooks.jsonl',
                    'stdout.jsonl',
                    'provider-' + (index + 1) + '.json',
                    'provider-' + (read + 1) + '.json',
                    'provider-' + (parentReturn + 1) + '.json',
                  ],
                });
                dimensions.mismatch = {
                  status: 'fixture',
                  reason:
                    'Production admission rejected the wrong actor, assignment digest and result digest on a signed capture of this native execution.',
                  evidence: [
                    proof('project/' + mismatch.path),
                    proof('project/admitted.json'),
                  ],
                };
              } catch (error) {
                record('admission-error.log', String(error));
                dimensions.mismatch.reason =
                  'Read admission incomplete: ' + error.message;
                dimensions.mismatch.evidence = [proof('admission-error.log')];
              }
            }
          }
        } else if (!omp) {
          dimensions.identity.reason =
            'Distinct child session and PID observed. The official Pi example did not supply an independent native agent ID in the child callback.';
          dimensions.identity.evidence = [receipt];
          if (
            exit?.[0] === 0 &&
            !timedOut &&
            !forced &&
            groupDrained &&
            !exists(reader.pid) &&
            reader.pid !== dispatch.pid &&
            parentReturn >= 0
          ) {
            record(
              'child-exit.json',
              JSON.stringify({
                childPid: reader.pid,
                processGroup: proc.pid,
                childAbsent: true,
                groupDrained,
              }),
            );
            dimensions.terminal = {
              status: 'observed-native',
              reason:
                'Official extension returned the child result; the distinct callback PID and entire subprocess group were absent after the parent closed.',
              evidence: [
                receipt,
                proof('stdout.jsonl'),
                proof('exit.json'),
                proof('child-exit.json'),
              ],
            };
          }
        }
      }
    } else
      dimensions.launch.evidence = [
        proof('stdout.jsonl'),
        proof('stderr.log'),
        proof('exit.json'),
      ];
  } catch (error) {
    record('error.log', String(error));
    if (dimensions.launch.status !== 'observed-native')
      dimensions.launch = {
        status: 'failed',
        reason: String(error),
        evidence: [proof('error.log')],
      };
    else
      dimensions.result = {
        status: 'failed',
        reason: String(error),
        evidence: [proof('error.log')],
      };
  } finally {
    server.closeAllConnections();
    server.close();
  }
  if (
    !options.cancelBeforeReturn &&
    dimensions.result.status === 'observed-native'
  ) {
    const late = await runQualification(
      {
        ...options,
        outputDir: join(outputDir, 'late'),
        cancelBeforeReturn: true,
      },
      harness,
    );
    const observed = late.dimensions.lateResult;
    dimensions.lateResult = {
      ...observed,
      evidence: observed.evidence.map((ref) => ({
        ...ref,
        path: 'late/' + ref.path,
      })),
    };
  }
  return finish();
}
export const qualify = (options) => runQualification(options, 'pi');
