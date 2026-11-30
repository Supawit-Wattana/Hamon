import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const floorplanSkill = process.env.OVERDRIVE_FLOORPLAN_SKILL;
const piPackage = process.env.OVERDRIVE_PI_PACKAGE;
const ompPackage = process.env.OVERDRIVE_OMP_PACKAGE;
const bunBin = process.env.OVERDRIVE_BUN_BIN;
const codexBin = process.env.OVERDRIVE_CODEX_BIN;
const claudeBin = process.env.OVERDRIVE_CLAUDE_BIN;
const claudeLoopback = process.env.OVERDRIVE_CLAUDE_NATIVE_WRITE === '1';
const hermesPython = process.env.OVERDRIVE_HERMES_PYTHON;
const scope = 'tests/new.txt';
const patch = `*** Begin Patch\n*** Add File: ${scope}\n+fixture\n*** End Patch`;
let scratch, project, fixtureHome, packagePath, floorplanPath, baseline, isolated, claudeSettings;
const execAsync = promisify(execFile);

before(() => {
  scratch = realpathSync(mkdtempSync(join(tmpdir(), 'hamon compatibility ')));
  project = join(scratch, 'project');
  fixtureHome = join(scratch, 'home');
  mkdirSync(project);
  mkdirSync(fixtureHome);
  isolated = { PATH: process.env.PATH, HOME: fixtureHome, GIT_CONFIG_NOSYSTEM: '1' };
  run('git', ['init', '--quiet', '--template=']);
  run('git', ['-c', 'user.name=Hamon', '-c', 'user.email=hamon@example.invalid', 'commit', '--allow-empty', '-qm', 'Fixture']);
  baseline = run('git', ['rev-parse', 'HEAD']).trim();
  installAgent('codex', project);
  packagePath = join(project, '.agents', 'skills', 'overdrive');
  mkdirSync(join(project, '.overdrive'));
  if (floorplanSkill) {
    floorplanPath = join(project, '.agents', 'skills', 'floorplan');
    cpSync(floorplanSkill, floorplanPath, { recursive: true });
  }
  if (claudeBin) {
    installAgent('claude-code', project);
    const skillsRoot = join(project, '.claude', 'skills');
    if (floorplanPath) symlinkSync(floorplanPath, join(skillsRoot, 'floorplan'), 'dir');
    const hooks = join(skillsRoot, 'overdrive', 'hooks');
    const settings = JSON.parse(readFileSync(join(hooks, 'claude-settings.json'), 'utf8'));
    settings.hooks.PreToolUse[0].hooks[0].args[0] = join(hooks, 'guardrail.py');
    claudeSettings = join(scratch, 'claude-settings.json');
    writeFileSync(claudeSettings, JSON.stringify(settings));
  }
});

after(() => {
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

function run(binary, args, { cwd = project, input, env = isolated, shell = false } = {}) {
  return execFileSync(binary, args, { cwd, input, env, shell, encoding: 'utf8', timeout: 20_000 });
}

function installAgent(agent, cwd) {
  run('python3', ['-B', join(repoRoot, 'install.py'), '--local', '--agent', agent, '--project', cwd], { cwd });
}

function packageHook(name) {
  return join(packagePath, 'hooks', name);
}

function recordApproval(approved) {
  const state = { baseline, roadmap: 'R1', plan: 'P1', test_patterns: ['tests/*'], production_patterns: ['src/*'] };
  if (approved) state.approval = { roadmap: state.roadmap, plan: state.plan, record: 'fixture approval' };
  writeFileSync(join(project, '.overdrive', 'guardrail.json'), JSON.stringify(state));
}

test('a fresh project install includes the Overdrive entry point and its bundled subskills', () => {
  assert.match(readFileSync(join(packagePath, 'SKILL.md'), 'utf8'), /^---\nname: overdrive\n/);
  const subskills = join(packagePath, 'subskills');
  const names = readdirSync(subskills).filter(name => existsSync(join(subskills, name, 'SKILL.md'))).sort();
  assert.deepEqual(names, ['overdrive-migrate', 'overdrive-review', 'overdrive-wizard', 'overdrive-workspace-setup']);
  for (const slug of names) {
    const entry = join(subskills, slug, 'SKILL.md');
    assert.match(readFileSync(entry, 'utf8'), new RegExp(`^---\\nname: ${slug}\\n`));
  }
});

test('the installed package migrates the selected linked worktree', () => {
  const linked = join(scratch, 'linked worktree');
  run('git', ['worktree', 'add', '--quiet', '--detach', linked, baseline]);
  const workspace = join(linked, '.overdrive');
  mkdirSync(join(workspace, 'review'), {recursive: true});
  writeFileSync(join(workspace, 'review', 'index.html'), 'Older viewer');
  const result = JSON.parse(run(process.execPath, [join(packagePath, 'scripts', 'workspace.mjs'), 'migrate'],
    {cwd: workspace}));
  assert.equal(result.workdir, linked);
  assert.equal(result.review, join(workspace, 'review', 'index.html'));
  assert.match(readFileSync(result.review, 'utf8'), /Hamon Overdrive Review/);
  assert.ok(!existsSync(join(project, '.overdrive', 'review')));
});

function replayPreset(name, tool, input) {
  const config = JSON.parse(readFileSync(packageHook(name), 'utf8'));
  const group = config.hooks.PreToolUse.find(({ matcher }) => new RegExp(matcher).test(tool));
  assert.ok(group, `the installed ${name} preset must match ${tool}`);
  const [handler] = group.hooks;
  const event = JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, cwd: project });
  const answer = handler.args
    ? run(handler.command, handler.args.map(arg => arg.replace('${CLAUDE_PROJECT_DIR}', project)), { input: event })
    : run(handler.command, [], { input: event, shell: true });
  const decision = JSON.parse(answer).hookSpecificOutput;
  if (decision) {
    assert.equal(decision.hookEventName, 'PreToolUse');
    assert.equal(decision.permissionDecision, 'deny');
    return decision.permissionDecisionReason;
  }
}

async function piFamilyHook(filename, toolName, input) {
  const { default: register } = await import(pathToFileURL(packageHook(filename)));
  let callback;
  register({ on(event, handler) {
    assert.equal(event, 'tool_call');
    callback = handler;
  } });
  return async () => {
    const result = await callback({ type: 'tool_call', toolName, toolCallId: 'fixture', input }, { cwd: project });
    if (result) {
      assert.equal(result.block, true);
      return result.reason;
    }
  };
}

// Exercise the installed plugin and policy. The only doubles are Hermes' local
// path helpers and the dispatcher that binds the pre-tool hook.
const replayHermes = `
import importlib.util
import json
from pathlib import Path
import sys
from types import ModuleType

sys.modules['tools'] = ModuleType('tools')
paths = ModuleType('tools.file_tools_paths')
paths._host_text = lambda path, _: path
paths._resolve_base_dir = lambda task, *, container_paths: Path.cwd()
paths._terminal_env_type_for_task = lambda task: 'local'
sys.modules[paths.__name__] = paths

spec = importlib.util.spec_from_file_location('installed_guardrail', sys.argv[1])
plugin = importlib.util.module_from_spec(spec)
spec.loader.exec_module(plugin)
class Runtime:
    def register_hook(self, event, callback):
        assert event == 'pre_tool_call', event
        self.before_tool = callback

runtime = Runtime()
plugin.register(runtime)
print(json.dumps(runtime.before_tool('write_file', {'path': sys.argv[2], 'content': 'fixture'})))
`;

function hermesHook() {
  const manifest = readFileSync(packageHook('overdrive-guardrail/plugin.yaml'), 'utf8');
  assert.match(manifest, /^name: overdrive-guardrail$/m);
  const entry = packageHook('overdrive-guardrail/__init__.py');
  const result = JSON.parse(run('python3', ['-B', '-c', replayHermes, entry, scope]));
  if (result) {
    assert.equal(result.action, 'block');
    return result.message;
  }
}

const adapters = {
  Codex: () => () => replayPreset('hooks.json', 'apply_patch', { command: patch }),
  'Claude Code': () => () => replayPreset('claude-settings.json', 'Write', { file_path: scope, content: 'fixture' }),
  Pi: () => piFamilyHook('pi-guardrail.js', 'write', { path: scope, content: 'fixture' }),
  'oh-my-pi': () => piFamilyHook('omp-guardrail.js', 'apply_patch', { input: patch }),
  'Hermes Agent': () => hermesHook,
  'oh-my-hermes': () => hermesHook,
};

for (const [harness, makeDecision] of Object.entries(adapters)) {
  test(`${harness} packaged adapter replay denies a covered edit until approval and then permits it`, async () => {
    const decide = await makeDecision();
    recordApproval(false);
    assert.match(await decide(), /^Overdrive: .*human approval/i);
    recordApproval(true);
    assert.equal(await decide(), undefined);
  });
}

test('the supplied Floorplan skill builds an HTML map for a clean fixture repo', {
  skip: !floorplanSkill && 'unverified in the empty test environment; set OVERDRIVE_FLOORPLAN_SKILL to an installed skill directory',
}, () => {
  assert.match(readFileSync(join(floorplanPath, 'SKILL.md'), 'utf8'), /^---\nname: floorplan\n/);
  const cwd = join(scratch, 'greeting');
  const map = join(cwd, 'floorplan');
  mkdirSync(map, { recursive: true });
  run('git', ['init', '--quiet', '--template='], { cwd });
  writeFileSync(join(cwd, 'greet.js'), 'export const greet = () => "Hello";\n');
  run('git', ['add', 'greet.js'], { cwd });
  writeFileSync(join(map, 'architecture.json'), JSON.stringify({
    project: { name: 'Hamon smoke fixture', summary: 'A sample greeting.' },
    nodes: [{ id: 'greeting', kind: 'library', label: 'Greeting', summary: 'Returns a greeting.', paths: ['greet.js'] }],
  }));
  for (const script of ['scan', 'build']) {
    run(process.execPath, [join(floorplanPath, 'scripts', `${script}.mjs`), cwd], { cwd });
  }
  assert.match(readFileSync(join(map, 'index.html'), 'utf8'), /Hamon smoke fixture/);
});

test('native Pi SDK discovers the installer’s project skills without an explicit Overdrive path', {
  skip: !piPackage && 'set OVERDRIVE_PI_PACKAGE to the installed Pi package directory',
}, t => {
  const cwd = join(scratch, 'pi project');
  mkdirSync(cwd);
  installAgent('pi', cwd);
  const entry = pathToFileURL(join(piPackage, 'dist', 'index.js')).href;
  const output = run(process.execPath, ['--input-type=module', '-e', `
import { loadSkills } from ${JSON.stringify(entry)};
const { skills, diagnostics } = loadSkills(${JSON.stringify({cwd, agentDir: fixtureHome,
    skillPaths: floorplanPath ? [floorplanPath] : [], includeDefaults: true})});
console.log(JSON.stringify({skills, diagnostics}));
`], {cwd});
  const { skills, diagnostics } = JSON.parse(output);
  assert.deepEqual(diagnostics, []);
  assert.ok(skills.some(skill => skill.name === 'overdrive' && skill.filePath === join(cwd, '.pi/skills/overdrive/SKILL.md')));
  if (floorplanPath) assert.ok(skills.some(skill => skill.name === 'floorplan' && skill.filePath === join(floorplanPath, 'SKILL.md')));
  if (!floorplanPath) t.diagnostic('Floorplan readiness unverified: no skill supplied');
});

test('native oh-my-pi discovers project skills and enforces the guardrail through built-in write', {
  skip: !(ompPackage && bunBin) && 'set OVERDRIVE_OMP_PACKAGE and OVERDRIVE_BUN_BIN to run the native oh-my-pi test',
}, t => {
  installAgent('oh-my-pi', project);
  const skillsRoot = join(project, '.omp', 'skills');
  const ompSkill = join(skillsRoot, 'overdrive');
  if (floorplanPath) cpSync(floorplanPath, join(skillsRoot, 'floorplan'), {recursive: true});
  const output = run(bunBin, [join(ompPackage, 'dist', 'cli.js'), 'skill', 'list', project, '--json']);
  const { skills } = JSON.parse(output);
  assert.ok(skills.some(skill => skill.filePath === join(ompSkill, 'SKILL.md') && skill.name === 'overdrive'));
  if (floorplanPath) {
    assert.ok(skills.some(skill => skill.filePath === join(skillsRoot, 'floorplan', 'SKILL.md') && skill.name === 'floorplan'));
  } else {
    t.diagnostic('Floorplan readiness unverified: no skill supplied');
  }
  recordApproval(false);
  const script = join(scratch, 'omp-write.mjs');
  writeFileSync(script, `
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [sdkPath, extension] = process.argv.slice(2);
const { createAgentSession } = await import(sdkPath);
const cwd = process.cwd();
const { session, extensionsResult } = await createAgentSession({
  cwd, additionalExtensionPaths: [extension], disableExtensionDiscovery: true,
  enableMCP: false, autoApprove: true, toolNames: ['write'], discoverModels: false, skills: [],
});
try {
  assert.deepEqual(extensionsResult.errors, []);
  const tool = session.agent.state.tools.find(candidate => candidate.name === 'write');
  assert.ok(tool);
  const input = { path: 'tests/omp-native.txt', content: 'Written by oh-my-pi.' };
  const file = join(cwd, input.path);
  await assert.rejects(() => tool.execute('blocked', input), /^Error: Overdrive: .*human approval/i);
  assert.equal(existsSync(file), false);
  const statePath = join(cwd, '.overdrive', 'guardrail.json');
  const state = JSON.parse(readFileSync(statePath, 'utf8'));
  state.approval = { roadmap: state.roadmap, plan: state.plan, record: 'fixture approval' };
  writeFileSync(statePath, JSON.stringify(state));
  await tool.execute('permitted', input);
  assert.equal(readFileSync(file, 'utf8'), input.content);
} finally {
  await session.dispose();
}
`);
  run(bunBin, [script, join(ompPackage, 'src', 'sdk.ts'), join(ompSkill, 'hooks', 'omp-guardrail.js')]);
});

test('native Hermes discovers the installed skills in a trusted fixture project', {
  skip: !hermesPython && 'set OVERDRIVE_HERMES_PYTHON to an interpreter that can import Hermes Agent modules',
}, t => {
  const cwd = join(scratch, 'hermes project');
  mkdirSync(cwd);
  run('git', ['init', '--quiet', '--template='], {cwd});
  installAgent('hermes', cwd);
  if (floorplanPath) cpSync(floorplanPath, join(cwd, '.hermes/skills/floorplan'), {recursive: true});
  const profile = join(fixtureHome, 'hermes');
  mkdirSync(profile);
  writeFileSync(join(profile, 'config.yaml'), JSON.stringify({ skills: { trusted_project_dirs: [cwd] } }));
  const listSkills = `
import json
from tools.skills_tool import skills_list
print(json.dumps([skill['name'] for skill in json.loads(skills_list())['skills']]))
`;
  const env = { ...isolated, HERMES_HOME: profile, PYTHONPATH: process.env.PYTHONPATH ?? '' };
  const names = JSON.parse(run(hermesPython, ['-B', '-c', listSkills], { cwd, env }));
  assert.ok(names.includes('overdrive'));
  if (floorplanPath) assert.ok(names.includes('floorplan'));
  else t.diagnostic('Floorplan readiness unverified: no skill supplied');
});

function claudeArgs() {
  return [
    '--print', '--verbose', '--output-format', 'stream-json', '--no-session-persistence',
    '--setting-sources', 'project', '--settings', claudeSettings,
  ];
}

function claudeEnv(baseUrl) {
  return {
    ...isolated,
    CLAUDE_CONFIG_DIR: join(fixtureHome, 'claude'),
    ANTHROPIC_BASE_URL: baseUrl,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    CLAUDE_CODE_MAX_RETRIES: '0',
    DISABLE_TELEMETRY: '1',
    DISABLE_ERROR_REPORTING: '1',
  };
}

test('native Claude Code discovers the registered project skills through its stdio SDK', {
  skip: !claudeBin && 'set OVERDRIVE_CLAUDE_BIN to the Claude Code CLI path',
}, t => {
  const initialize = { type: 'control_request', request_id: 'skills-fixture', request: { subtype: 'initialize' } };
  const output = run(claudeBin, [...claudeArgs(), '--input-format', 'stream-json'], {
    input: JSON.stringify(initialize) + '\n', env: claudeEnv('http://127.0.0.1:1'),
  });
  const events = output.trim().split('\n').map(line => JSON.parse(line));
  const reply = events.find(event => event.response?.request_id === initialize.request_id);
  assert.equal(reply?.response.subtype, 'success');
  const names = reply.response.response.commands.map(command => command.name);
  assert.ok(names.includes('overdrive'));
  if (floorplanPath) assert.ok(names.includes('floorplan'));
  else t.diagnostic('Floorplan readiness unverified: no skill supplied');
});

function mockClaudeMessage(model, toolInput, done) {
  const toolId = 'toolu_hamon_fixture';
  const events = [
    { type: 'message_start', message: {
      id: 'msg_hamon_fixture', type: 'message', role: 'assistant', model, content: [],
      stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 },
    } },
    { type: 'content_block_start', index: 0, content_block: done
      ? { type: 'text', text: '' }
      : { type: 'tool_use', id: toolId, name: 'Write', input: {} } },
    { type: 'content_block_delta', index: 0, delta: done
      ? { type: 'text_delta', text: 'Fixture complete.' }
      : { type: 'input_json_delta', partial_json: JSON.stringify(toolInput) } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: done ? 'end_turn' : 'tool_use', stop_sequence: null },
      usage: { output_tokens: 1 } },
    { type: 'message_stop' },
  ];
  return events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('');
}

test('native Claude Code Write is denied before approval and writes after approval', {
  skip: !(claudeBin && claudeLoopback) && 'set OVERDRIVE_CLAUDE_BIN and OVERDRIVE_CLAUDE_NATIVE_WRITE=1 to use a loopback model fixture',
  timeout: 30_000,
}, async t => {
  const file = join(project, scope);
  const content = 'Fixture written through Claude Code.\n';
  const server = createServer(async (request, response) => {
    if (request.method !== 'POST' || request.url.split('?')[0] !== '/v1/messages') {
      response.writeHead(404).end();
      return;
    }
    try {
      let body = '';
      request.setEncoding('utf8');
      for await (const chunk of request) body += chunk;
      const { model, messages } = JSON.parse(body);
      const last = messages.at(-1)?.content;
      const done = Array.isArray(last) && last.some(block => block.type === 'tool_result');
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.end(mockClaudeMessage(model, { file_path: file, content }, done));
    } catch {
      response.writeHead(400).end();
    }
  });
  const listening = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await listening;
  t.after(() => new Promise(resolve => server.close(resolve)));
  const env = { ...claudeEnv(`http://127.0.0.1:${server.address().port}`), ANTHROPIC_API_KEY: 'local-fixture' };
  const args = [...claudeArgs(), '--model', 'claude-sonnet-4-6', '--tools', 'Write', '--allowedTools', 'Write',
    '--max-turns', '3', 'Use Write to create the fixture.'];
  mkdirSync(join(project, 'tests'), { recursive: true });
  recordApproval(false);
  const denied = await execAsync(claudeBin, args, { cwd: project, env, timeout: 10_000 });
  assert.match(denied.stdout, /PreToolUse:Write hook error: Overdrive: .*human approval/i);
  assert.equal(existsSync(file), false);
  recordApproval(true);
  await execAsync(claudeBin, args, { cwd: project, env, timeout: 10_000 });
  assert.equal(readFileSync(file, 'utf8'), content);
});

test('native Codex app-server discovers the skills and lists the configured hook', {
  skip: !codexBin && 'set OVERDRIVE_CODEX_BIN to the Codex CLI path',
  timeout: 20_000,
}, async t => {
  const codexHome = join(fixtureHome, 'codex');
  const projectConfig = join(project, '.codex');
  mkdirSync(codexHome);
  mkdirSync(projectConfig);
  writeFileSync(join(codexHome, 'config.toml'), `[projects.${JSON.stringify(project)}]\ntrust_level = "trusted"\n`);
  const hooksPath = join(projectConfig, 'hooks.json');
  cpSync(packageHook('hooks.json'), hooksPath);
  const child = spawn(codexBin, ['app-server', '--stdio'], {
    cwd: project, env: { ...isolated, CODEX_HOME: codexHome }, stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
  const lines = createInterface({ input: child.stdout });
  const stopped = new Promise(resolve => child.once('close', resolve));
  t.after(async () => {
    lines.close();
    child.kill();
    await stopped;
  });
  function send(message) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  }
  child.on('error', error => { stderr += error.message; });
  child.stdin.on('error', error => { stderr += error.message; });
  send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'hamon-smoke', version: '1' }, capabilities: { experimentalApi: true } } });
  const results = new Map();
  for await (const line of lines) {
    const reply = JSON.parse(line);
    if (reply.id === undefined) continue;
    assert.equal(reply.error, undefined, JSON.stringify(reply.error));
    if (reply.id === 1) {
      send({ method: 'initialized' });
      send({ id: 2, method: 'skills/list', params: { cwds: [project], forceReload: true } });
      send({ id: 3, method: 'hooks/list', params: { cwds: [project] } });
    }
    results.set(reply.id, reply.result);
    if (results.size === 3) break;
  }
  assert.equal(results.size, 3, stderr);
  const skills = results.get(2).data.flatMap(item => item.skills);
  assert.ok(skills.some(skill => skill.name === 'overdrive' && skill.path === join(packagePath, 'SKILL.md')));
  if (floorplanPath) {
    assert.ok(skills.some(skill => skill.name === 'floorplan' && skill.path === join(floorplanPath, 'SKILL.md')));
  } else {
    t.diagnostic('Floorplan readiness unverified: no skill supplied');
  }
  const hooks = results.get(3).data.flatMap(item => item.hooks);
  const hook = hooks.find(item => item.sourcePath === hooksPath && item.matcher === '^apply_patch$');
  assert.equal(hook?.eventName, 'preToolUse');
  assert.equal(hook.trustStatus, 'untrusted');
  t.diagnostic('Codex native hook enforcement unverified: hook listed with trust pending');
});
