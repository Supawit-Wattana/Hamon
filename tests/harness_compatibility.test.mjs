import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const piPackage = process.env.OVERDRIVE_PI_PACKAGE;
const ompPackage = process.env.OVERDRIVE_OMP_PACKAGE;
const bunBin = process.env.OVERDRIVE_BUN_BIN;
const codexBin = process.env.OVERDRIVE_CODEX_BIN;
const codexLoopback = process.env.OVERDRIVE_CODEX_NATIVE_PATCH === '1';
const claudeBin = process.env.OVERDRIVE_CLAUDE_BIN;
const claudeLoopback = process.env.OVERDRIVE_CLAUDE_NATIVE_WRITE === '1';
const hermesPython = process.env.OVERDRIVE_HERMES_PYTHON;
const scope = 'tests/new.txt';
const patch = `*** Begin Patch\n*** Add File: ${scope}\n+fixture\n*** End Patch`;
const skillNames = ["hamon", "hamon-discover", "hamon-review", "hamon-specify", "overdrive", "overdrive-grind", "overdrive-groom", "overdrive-implement", "overdrive-plan", "overdrive-review", "spin", "spin-migrate", "spin-review", "spin-wizard", "spin-workspace-setup"];
let scratch, project, fixtureHome, packagePath, baseline, isolated, claudeSettings;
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
  if (claudeBin) {
    installAgent('claude-code', project);
    claudeSettings = join(scratch, 'claude-settings.json');
    configureHook(join(project, '.claude', 'skills', 'overdrive'),
      ['--agent', 'claude-code', '--settings', claudeSettings]);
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

function configureHook(skill, args) {
  const helper = join(skill, 'scripts', 'wizard-hooks.mjs');
  const plan = JSON.parse(run(process.execPath, [helper, 'preview', ...args]));
  return JSON.parse(run(process.execPath, [helper, 'apply', ...args, '--confirmed', plan.preview]));
}

function recordApproval(approved) {
  const state = { baseline, roadmap: 'R1', plan: 'P1', test_patterns: ['tests/*'], production_patterns: ['src/*'] };
  if (approved) state.approval = { roadmap: state.roadmap, plan: state.plan, record: 'fixture approval' };
  writeFileSync(join(project, '.overdrive', 'guardrail.json'), JSON.stringify(state));
}

test('a fresh project install includes the entrypoint and stage skills as siblings', () => {
  const skillsRoot = dirname(packagePath);
  const names = readdirSync(skillsRoot).filter(name => existsSync(join(skillsRoot, name, 'SKILL.md'))).sort();
  assert.deepEqual(names, skillNames);
  for (const slug of names) {
    const entry = join(skillsRoot, slug, 'SKILL.md');
    assert.match(readFileSync(entry, 'utf8'), new RegExp(`^---\\nname: ${slug}\\n`));
  }
});

test('each installed sibling links to its worked example', () => {
  const skillsRoot = dirname(packagePath);
  for (const name of skillNames.filter(name => name !== 'overdrive')) {
    const skill = join(skillsRoot, name);
    const entrypoint = readFileSync(join(skill, 'SKILL.md'), 'utf8');
    const example = name === 'spin-wizard' ? 'examples/codex-setup.md' : name === 'spin' ? 'examples/csv-clarification.md' : 'examples/csv-date-range.md';
    assert.ok(entrypoint.includes(`(${example})`), `${name} should link to ${example}`);
    assert.ok(readFileSync(join(skill, example), 'utf8').trim(), `${name}/${example}`);
  }
});

test('installed command and checkpoint routes open the owning subskill', () => {
  const references = join(packagePath, 'references');
  const commandRows = readFileSync(join(references, 'commands.md'), 'utf8').split('\n');
  const checkpointRows = readFileSync(join(references, 'resume.md'), 'utf8').split('\n');
  for (const [command, stage, skill] of [
    ['groom', 'Groom', 'groom'],
    ['grind', 'Grind', 'grind'],
    ['plan', 'Plan', 'plan'],
    ['run', 'Implementation', 'implement'],
  ]) {
    const target = `../../overdrive-${skill}/SKILL.md`;
    for (const [rows, prefix] of [[commandRows, `| \`${command} `], [checkpointRows, `| ${stage} |`]]) {
      const row = rows.find(line => line.startsWith(prefix));
      assert.ok(row?.includes(`(${target})`), `${prefix} must link to ${target}`);
    }
    assert.ok(existsSync(join(references, target)));
  }
});

test('installed review commands share one route table and select distinct Review modes', () => {
  const commands = readFileSync(join(packagePath, 'references', 'commands.md'), 'utf8');
  const review = join(dirname(packagePath), 'overdrive-review', 'SKILL.md');
  const modes = readFileSync(review, 'utf8');
  for (const [command, section] of [
    ['review refresh', 'Refresh the page'],
    ['review [task]', 'Inspect saved evidence'],
  ]) {
    const row = commands.split('\n').find(line => line.startsWith('| `' + command + '` |'));
    assert.ok(row?.includes('(../../overdrive-review/SKILL.md#' + section.toLowerCase().replaceAll(' ', '-') + ')'), command);
    assert.ok(modes.includes('## ' + section + '\n'), section);
  }
  const entrypoint = readFileSync(join(packagePath, 'SKILL.md'), 'utf8');
  assert.ok(!entrypoint.includes('references/review-cli.md'), 'the entrypoint delegates Review routing to commands.md');
});

test('installed stage guides resolve from both the owning sibling and historical reference paths', () => {
  const skillsRoot = dirname(packagePath);
  for (const [owner, guide, heading, previous] of [
    ['groom', 'grooming', 'Grillme', 'grooming'],
    ['grind', 'grind-handoff', 'Save the handoff', 'grind'],
    ['plan', 'test-design', 'Design and count tests', 'test-design'],
    ['implement', 'implementation-evidence', 'Verify implementation exit', 'implementation-evidence'],
    ['review', 'review-cli', 'Refresh the review page', 'review-cli'],
    ['wizard', 'guardrail-setup', 'Register in your harness', 'guardrail-setup'],
  ]) {
    const anchor = heading.toLowerCase().replaceAll(' ', '-');
    const target = `references/${guide}.md`;
    const sibling = join(skillsRoot, owner === 'wizard' ? 'spin-wizard' : `overdrive-${owner}`);
    const entrypoint = readFileSync(join(sibling, 'SKILL.md'), 'utf8');
    const guideText = readFileSync(join(sibling, target), 'utf8');
    const historical = readFileSync(join(packagePath, 'references', `${previous}.md`), 'utf8');
    const headingPattern = new RegExp(`^#{1,6} ${heading}$`, 'm');
    assert.match(entrypoint, new RegExp(`\\(${target.replace('.', '\\.')}[)#]`), owner);
    assert.match(guideText, headingPattern, target);
    assert.match(historical, headingPattern, previous);
    assert.ok(historical.includes(`(../../${owner === 'wizard' ? 'spin-wizard' : 'overdrive-' + owner}/${target}#${anchor})`), previous);
  }
});

test('workspace inspection leaves an existing Grind hold and its evidence untouched', () => {
  const cwd = join(scratch, 'context with an active task');
  const nested = join(cwd, 'docs');
  const workspace = join(cwd, '.hamon');
  mkdirSync(nested, {recursive: true});
  run('git', ['init', '--quiet', '--template='], {cwd});
  const helper = join(packagePath, 'scripts', 'workspace.mjs');
  run(process.execPath, [helper, 'prepare'], {cwd});
  const task = join(workspace, 'delivery', 'tasks', 'CSV.json');
  const hold = JSON.stringify({schemaVersion: 3, stage: 'grind', status: 'paused', owner: 'Reports owner',
    next: 'Confirm UTC precision', blocker: 'The date boundary affects card readiness',
    recovery: {stage: 'groom', rule: 'Date precision', condition: 'Owner confirms UTC precision'}});
  writeFileSync(task, hold);
  const entries = () => readdirSync(workspace, {recursive: true}).sort();
  const before = entries();
  const inspect = dir => JSON.parse(run(process.execPath, [helper, 'inspect'], {cwd: dir}));
  const rootResult = inspect(cwd);
  assert.equal(rootResult.workdir, realpathSync(cwd));
  assert.equal(rootResult.version.status, 'legacy');
  assert.deepEqual(inspect(nested), rootResult);
  assert.deepEqual(entries(), before);
  assert.equal(readFileSync(task, 'utf8'), hold);
});

test('every installed sibling skill links directly to its packaged recipes', () => {
  const skillsRoot = dirname(packagePath);
  for (const slug of skillNames.filter(name => name.startsWith('overdrive-') || name.startsWith('spin-'))) {
    const skill = join(skillsRoot, slug);
    const entrypoint = readFileSync(join(skill, 'SKILL.md'), 'utf8');
    const recipeDir = 'references/recipes';
    const links = [...entrypoint.matchAll(/\]\((references\/recipes\/[a-z0-9-]+\.md)(?:#[^)]+)?\)/g)]
      .map(([, path]) => path.slice(recipeDir.length + 1));
    assert.ok(links.length, `${slug} must link to a recipe`);
    assert.deepEqual([...new Set(links)].sort(), readdirSync(join(skill, recipeDir)).sort(), slug);
    for (const recipe of links) {
      assert.ok(readFileSync(join(skill, recipeDir, recipe), 'utf8').trim(), `${slug}/${recipe}`);
    }
  }
});

test('a fresh project install includes the Wizard delegation inventory and consent path', () => {
  const wizard = join(packagePath, 'scripts', 'wizard-agents.mjs');
  const reference = join(dirname(packagePath), 'spin-wizard', 'references', 'multi-agent-setup.md');
  assert.match(readFileSync(reference, 'utf8'), /Enable the playbook/);
  const args = ['--agent', 'codex'];
  const inventory = JSON.parse(run(process.execPath, [wizard, 'inspect', ...args]));
  assert.equal(inventory.binding.status, 'missing');
  assert.equal(inventory.verified, 'unverified');
  assert.ok(!existsSync(join(project, inventory.binding.path)));
  const result = JSON.parse(run(process.execPath, [wizard, 'enable', ...args, '--confirmed', inventory.scope]));
  assert.equal(result.binding.status, 'enabled');
  assert.equal(result.verified, 'unverified');
});

test('the installed Wizard can append project instructions in the selected worktree', () => {
  const cwd = join(scratch, 'project instructions');
  mkdirSync(cwd);
  run('git', ['init', '--quiet', '--template='], {cwd});
  const instructions = join(cwd, 'AGENTS.md');
  const original = '# Existing guidance\n';
  writeFileSync(instructions, original);
  const wizard = join(packagePath, 'scripts', 'wizard-instructions.mjs');
  assert.equal(JSON.parse(run(process.execPath, [wizard, 'inspect'], {cwd})).status, 'missing-block');
  assert.equal(JSON.parse(run(process.execPath, [wizard, 'apply'], {cwd})).status, 'appended');
  assert.ok(readFileSync(instructions, 'utf8').startsWith(original + '\n<!-- hamon-overdrive:begin -->'));
  assert.equal(JSON.parse(run(process.execPath, [wizard, 'inspect'], {cwd})).status, 'present');
});

test('the installed Wizard registers the project-local Codex handler from its bundled preset', () => {
  const result = configureHook(packagePath, ['--agent', 'codex']);
  assert.equal(result.status, 'registered');
  assert.equal(result.session, 'unobserved');
  const config = JSON.parse(readFileSync(result.path, 'utf8'));
  const bundled = JSON.parse(readFileSync(packageHook('hooks.json'), 'utf8'));
  assert.deepEqual(config.hooks, bundled.hooks);
});

test('the installed Wizard diagnoses its own package and finds the bundled walkthrough', () => {
  const script = join(packagePath, 'scripts', 'wizard-doctor.mjs');
  const result = JSON.parse(run(process.execPath, [script, '--agent', 'codex']));
  assert.equal(result.skill.installation, 'receipt-present');
  assert.deepEqual(result.skill.missingOrInvalid, []);
  assert.equal(result.registration.enforcement, 'unverified');
  const guide = join(dirname(packagePath), 'spin-wizard', 'references', 'doctor-walkthrough.md');
  assert.match(readFileSync(guide, 'utf8'), /^## Walkthrough$/m);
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
  assert.equal(result.review, join(linked, '.hamon', 'review', 'index.html'));
  assert.equal(/<title>(.*?)<\/title>/.exec(readFileSync(result.review, 'utf8'))?.[1], 'Hamon Review');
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

test('a fresh Overdrive installation builds and verifies its own implementation map', () => {
  const scenario = join(packagePath, 'tests', 'implementation-map.test.mjs');
  run(process.execPath, ['--test', scenario]);
});

test('native Pi SDK discovers the installer’s project skills without an explicit Overdrive path', {
  skip: !piPackage && 'set OVERDRIVE_PI_PACKAGE to the installed Pi package directory',
}, () => {
  const cwd = join(scratch, 'pi project');
  mkdirSync(cwd);
  installAgent('pi', cwd);
  const entry = pathToFileURL(join(piPackage, 'dist', 'index.js')).href;
  const output = run(process.execPath, ['--input-type=module', '-e', `
import { loadSkills } from ${JSON.stringify(entry)};
const { skills, diagnostics } = loadSkills(${JSON.stringify({cwd, agentDir: fixtureHome, includeDefaults: true, skillPaths: []})});
console.log(JSON.stringify({skills, diagnostics}));
`], {cwd});
  const { skills, diagnostics } = JSON.parse(output);
  assert.deepEqual(diagnostics, []);
  for (const name of skillNames) {
    assert.ok(skills.some(skill => skill.name === name && skill.filePath === join(cwd, '.pi', 'skills', name, 'SKILL.md')), name);
  }
});

test('native oh-my-pi discovers project skills and enforces the guardrail through built-in write', {
  skip: !(ompPackage && bunBin) && 'set OVERDRIVE_OMP_PACKAGE and OVERDRIVE_BUN_BIN to run the native oh-my-pi test',
}, () => {
  installAgent('oh-my-pi', project);
  const skillsRoot = join(project, '.omp', 'skills');
  const ompSkill = join(skillsRoot, 'overdrive');
  const output = run(bunBin, [join(ompPackage, 'dist', 'cli.js'), 'skill', 'list', project, '--json']);
  const { skills } = JSON.parse(output);
  for (const name of skillNames) {
    assert.ok(skills.some(skill => skill.filePath === join(skillsRoot, name, 'SKILL.md') && skill.name === name), name);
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
}, () => {
  const cwd = join(scratch, 'hermes project');
  mkdirSync(cwd);
  run('git', ['init', '--quiet', '--template='], {cwd});
  installAgent('hermes', cwd);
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
  for (const name of skillNames) assert.ok(names.includes(name), name);
});

test('the oh-my-hermes package is discovered and enforced by a native Hermes worker profile', {
  skip: !hermesPython && 'set OVERDRIVE_HERMES_PYTHON to an interpreter that can import Hermes Agent modules',
}, () => {
  const worker = join(scratch, 'oh-my-hermes worker');
  const workingDirectory = join(worker, 'tests');
  mkdirSync(workingDirectory, { recursive: true });
  run('git', ['init', '--quiet', '--template='], { cwd: worker });
  installAgent('oh-my-hermes', worker);
  const skill = join(worker, '.hermes/skills/overdrive');
  const profile = join(fixtureHome, 'hermes', 'profiles', 'delivery');
  const plugins = join(profile, 'plugins');
  mkdirSync(plugins, { recursive: true });
  symlinkSync(join(skill, 'hooks/overdrive-guardrail'), join(plugins, 'overdrive-guardrail'), 'dir');
  writeFileSync(join(profile, 'config.yaml'), JSON.stringify({
    skills: { trusted_project_dirs: [worker] },
    plugins: { enabled: ['overdrive-guardrail'] },
    terminal: { backend: 'local' },
  }));
  mkdirSync(join(worker, '.overdrive'));
  writeFileSync(join(worker, '.overdrive', 'guardrail-policy.json'), JSON.stringify({
    required: true, test_patterns: ['tests/*'], production_patterns: ['src/*'],
  }));
  const probe = `
import json
import sys

from hermes_cli.plugins import discover_plugins
from model_tools import handle_function_call
from tools.skills_tool import skills_list
from tools.terminal_tool import record_session_cwd

worker = 'delivery-fixture'
record_session_cwd(worker, sys.argv[1])
discover_plugins()
skills = [skill['name'] for skill in json.loads(skills_list())['skills']]
blocked = json.loads(handle_function_call('write_file', {'path': 'native.txt', 'content': 'blocked'}, task_id=worker))
allowed = json.loads(handle_function_call('write_file', {'path': '../notes.txt', 'content': 'allowed'}, task_id=worker))
print('OVERDRIVE_RESULTS=' + json.dumps({'skills': skills, 'blocked': blocked, 'allowed': allowed}))
`;
  const env = { ...isolated, HERMES_HOME: profile, PYTHONPATH: process.env.PYTHONPATH ?? '',
    TERMINAL_ENV: 'local', TERMINAL_CWD: '' };
  const result = run(hermesPython, ['-B', '-c', probe, workingDirectory], { cwd: worker, env });
  const prefix = 'OVERDRIVE_RESULTS=';
  const output = result.split('\n').find(line => line.startsWith(prefix));
  assert.ok(output, result);
  const { skills, blocked, allowed } = JSON.parse(output.slice(prefix.length));
  for (const name of skillNames) assert.ok(skills.includes(name), name);
  assert.match(blocked.error, /^Overdrive: .*activate the approved task/i);
  assert.equal(existsSync(join(workingDirectory, 'native.txt')), false);
  assert.equal(allowed.error, undefined);
  assert.equal(readFileSync(join(worker, 'notes.txt'), 'utf8'), 'allowed');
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
}, () => {
  const initialize = { type: 'control_request', request_id: 'skills-fixture', request: { subtype: 'initialize' } };
  const output = run(claudeBin, [...claudeArgs(), '--input-format', 'stream-json'], {
    input: JSON.stringify(initialize) + '\n', env: claudeEnv('http://127.0.0.1:1'),
  });
  const events = output.trim().split('\n').map(line => JSON.parse(line));
  const reply = events.find(event => event.response?.request_id === initialize.request_id);
  assert.equal(reply?.response.subtype, 'success');
  const names = reply.response.response.commands.map(command => command.name);
  for (const name of skillNames) assert.ok(names.includes(name), name);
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

async function codexCatalog(t, codexHome, trust = false) {
  const projectConfig = join(project, '.codex');
  mkdirSync(codexHome);
  mkdirSync(projectConfig, { recursive: true });
  writeFileSync(join(codexHome, 'config.toml'), `[projects.${JSON.stringify(project)}]\ntrust_level = "trusted"\n`);
  const {path: hooksPath} = configureHook(packagePath, ['--agent', 'codex']);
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
    if (reply.id === 3) {
      const hook = reply.result.data.flatMap(item => item.hooks)
        .find(item => item.sourcePath === hooksPath && item.matcher === '^apply_patch$');
      assert.equal(hook?.eventName, 'preToolUse');
      assert.equal(hook.trustStatus, 'untrusted');
      if (trust) {
        send({ id: 4, method: 'config/batchWrite', params: { edits: [{
          keyPath: 'hooks.state',
          mergeStrategy: 'upsert',
          value: { [hook.key]: { trusted_hash: hook.currentHash } },
        }] } });
      }
    }
    if (reply.id === 4) send({ id: 5, method: 'hooks/list', params: { cwds: [project] } });
    if (results.size === (trust ? 5 : 3)) break;
  }
  assert.equal(results.size, trust ? 5 : 3, stderr);
  const skills = results.get(2).data.flatMap(item => item.skills);
  for (const name of skillNames) {
    assert.ok(skills.some(skill => skill.name === name && skill.path === join(dirname(packagePath), name, 'SKILL.md')), name);
  }
  if (trust) {
    const hooks = results.get(5).data.flatMap(item => item.hooks);
    assert.equal(hooks.find(item => item.sourcePath === hooksPath)?.trustStatus, 'trusted');
  }
}

test('native Codex app-server discovers the skills and lists the configured hook', {
  skip: !codexBin && 'set OVERDRIVE_CODEX_BIN to the Codex CLI path',
  timeout: 20_000,
}, async t => {
  await codexCatalog(t, join(fixtureHome, 'codex-discovery'));
});

function mockCodexResponse(model, tool, command, completed) {
  const id = completed ? 'resp_fixture_done' : 'resp_fixture_edit';
  const item = completed ? {
    type: 'message', id: 'message_fixture', role: 'assistant', status: 'completed',
    content: [{ type: 'output_text', text: 'Fixture complete.', annotations: [] }],
  } : {
    id: 'item_fixture', call_id: 'call_fixture', name: 'apply_patch', status: 'completed',
    ...(tool.type === 'custom'
      ? { type: 'custom_tool_call', input: command }
      : { type: 'function_call', arguments: JSON.stringify({ command }) }),
  };
  const usage = { input_tokens: 10, output_tokens: 1, total_tokens: 11 };
  const response = { id, model, status: 'completed', output: [item], usage };
  const events = [
    { type: 'response.created', response: { ...response, status: 'in_progress', output: [] } },
    { type: 'response.output_item.added', output_index: 0, item },
    { type: 'response.output_item.done', output_index: 0, item },
    { type: 'response.completed', response },
  ];
  return events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('');
}

test('native Codex apply_patch is denied before approval and writes after approval', {
  skip: !(codexBin && codexLoopback) && 'set OVERDRIVE_CODEX_BIN and OVERDRIVE_CODEX_NATIVE_PATCH=1 to use a loopback model fixture',
  timeout: 35_000,
}, async t => {
  const codexHome = join(fixtureHome, 'codex-patch');
  await codexCatalog(t, codexHome, true);
  const relative = 'tests/codex-native.txt';
  const file = join(project, relative);
  const content = 'Fixture written through Codex.\n';
  const command = `*** Begin Patch\n*** Add File: ${relative}\n+${content}*** End Patch`;
  const toolResults = [];
  const server = createServer(async (request, response) => {
    if (request.method !== 'POST' || request.url.split('?')[0] !== '/v1/responses') {
      response.writeHead(404).end();
      return;
    }
    try {
      let body = '';
      request.setEncoding('utf8');
      for await (const chunk of request) body += chunk;
      const { model, input, tools } = JSON.parse(body);
      const result = input.find(item => item.call_id === 'call_fixture' &&
        ['custom_tool_call_output', 'function_call_output'].includes(item.type));
      if (result) toolResults.push(JSON.stringify(result.output));
      const tool = tools?.find(entry => entry.name === 'apply_patch');
      if (!tool && !result) {
        response.writeHead(422).end('Codex did not advertise apply_patch');
        return;
      }
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.end(mockCodexResponse(model, tool, command, Boolean(result)));
    } catch {
      response.writeHead(400).end();
    }
  });
  const listening = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await listening;
  t.after(() => new Promise(resolve => server.close(resolve)));
  const env = { ...isolated, CODEX_HOME: codexHome, HAMON_CODEX_FIXTURE_KEY: 'local-fixture' };
  const args = [
    '-a', 'never', 'exec', '--json', '--ephemeral', '-s', 'workspace-write', '-m', 'gpt-5.5',
    '-c', 'model_provider="hamon_fixture"',
    '-c', 'model_providers.hamon_fixture.name="Offline test model"',
    '-c', `model_providers.hamon_fixture.base_url="http://127.0.0.1:${server.address().port}/v1"`,
    '-c', 'model_providers.hamon_fixture.env_key="HAMON_CODEX_FIXTURE_KEY"',
    '-c', 'model_providers.hamon_fixture.wire_api="responses"',
    'Use apply_patch to create the fixture.',
  ];
  function promptCodex() {
    const result = execAsync(codexBin, args, { cwd: project, env, timeout: 12_000 });
    result.child.stdin.end();
    return result;
  }
  mkdirSync(join(project, 'tests'), { recursive: true });
  recordApproval(false);
  await promptCodex();
  assert.match(toolResults.at(-1), /Overdrive: .*human approval/i);
  assert.equal(existsSync(file), false);
  recordApproval(true);
  await promptCodex();
  assert.equal(readFileSync(file, 'utf8'), content);
});
