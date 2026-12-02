import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/wizard-agents.mjs', import.meta.url));

function fixture(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'overdrive-wizard-')));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const project = join(dir, 'project');
  const home = join(dir, 'home');
  mkdirSync(project);
  mkdirSync(home);
  execFileSync('git', ['init', '-q', '--template='], {cwd: project});
  const env = {PATH: process.env.PATH, HOME: home, USERPROFILE: home, LOCALAPPDATA: join(home, 'local')};
  function file(path, content = 'configuration contents must stay private') {
    mkdirSync(dirname(path), {recursive: true});
    writeFileSync(path, content);
  }
  function run(args, {cwd = project, vars = {}, fail} = {}) {
    const result = spawnSync(process.execPath, [script, ...args], {cwd, env: {...env, ...vars}, encoding: 'utf8'});
    if (fail) {
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, fail);
      return;
    }
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /contents must stay private/);
    return JSON.parse(result.stdout);
  }
  return {dir, project, home, file, run};
}

test('Wizard discovers candidate native sources for each of the six harnesses without loading them', t => {
  const {project, home, file, run} = fixture(t);
  const cwd = join(project, 'packages', 'api');
  const codex = join(home, 'codex-config');
  const claude = join(home, 'claude-config');
  const pi = join(home, 'pi-config');
  const omp = join(home, '.omp-custom', 'profiles', 'local', 'agent');
  const hermes = join(home, 'hermes', 'profiles', 'reviewer');
  const vars = {CODEX_HOME: codex, CLAUDE_CONFIG_DIR: claude, PI_CODING_AGENT_DIR: pi,
    PI_CONFIG_DIR: '.omp-custom', OMP_PROFILE: 'local', HERMES_HOME: hermes};

  const cases = [
    ['codex', [join(project, '.codex/agents/planner.toml'), join(codex, 'agents/reviewer.toml')]],
    ['claude-code', [join(cwd, '.claude/agents/review/reviewer.md'), join(claude, 'agents/tester.md')]],
    ['pi', [join(project, '.pi/extensions/workers/index.ts'), join(pi, 'extensions/delegate.ts')]],
    ['omp', [join(cwd, '.omp/agents/reader.md'), join(omp, 'agents/reviewer.md'), join(omp, 'config.yaml')]],
    ['hermes', [join(hermes, 'config.yaml'), join(project, '.hermes/config.yaml')]],
    ['oh-my-hermes', [join(hermes, 'config.yaml'), join(project, '.hermes/config.yaml')]],
  ];
  for (const [, paths] of cases) for (const path of paths) file(path);
  file(join(codex, 'auth.json'));
  file(join(hermes, '.env'));

  for (const [agent, paths] of cases) {
    const result = run(['inspect', '--agent', agent], {cwd, vars});
    const locations = result.sources.flatMap(source => [source.path, ...source.entries.map(entry => join(source.path, entry))]);
    for (const path of paths) {
      const expected = path.endsWith(join('workers', 'index.ts')) ? dirname(path) : path;
      assert.ok(locations.includes(expected), expected);
    }
    assert.equal(result.profile, agent === 'omp' ? 'local' : agent.includes('hermes') ? 'reviewer' : 'default');
    assert.equal(result.binding.status, 'missing');
    assert.equal(result.available, 'unknown');
    assert.equal(result.verified, 'unverified');
    assert.doesNotMatch(JSON.stringify(result), /auth\.json|\/\.env"/);
  }
  assert.ok(!existsSync(join(project, '.overdrive')));
});

test('Wizard opt-in is confirmed for an exact scope and reusable only in that scope', t => {
  const {dir, project, home, file, run} = fixture(t);
  const primary = ['--agent', 'Hermes Agent', '--profile', 'reviewer', '--config-dir', join(home, 'hermes-a')];
  const secondary = ['--agent', 'hermes', '--profile', 'reviewer', '--config-dir', join(home, 'hermes-b')];
  const candidate = run(['inspect', ...primary]);
  run(['enable', ...primary], {fail: /confirmation/i});
  run(['enable', ...secondary, '--confirmed', candidate.scope], {fail: /confirmation/i});
  assert.ok(!existsSync(join(project, '.overdrive')));

  const enabled = run(['enable', ...primary, '--confirmed', candidate.scope]);
  const saved = readFileSync(join(project, enabled.binding.path), 'utf8');
  assert.equal(enabled.binding.status, 'enabled');
  assert.equal(run(['inspect', ...primary]).binding.status, 'enabled');
  assert.equal(run(['enable', ...primary, '--confirmed', candidate.scope]).binding.status, 'enabled');
  assert.equal(readFileSync(join(project, enabled.binding.path), 'utf8'), saved);
  assert.doesNotMatch(saved, /hermes-a|configuration contents/);
  assert.equal(run(['inspect', ...secondary]).binding.status, 'missing');
  assert.equal(run(['inspect', '--agent', 'hermes', '--profile', 'planner', ...primary.slice(4)]).binding.status, 'missing');
  assert.equal(run(['inspect', '--agent', 'oh-my-hermes', ...primary.slice(2)]).binding.status, 'missing');
  run(['inspect', ...primary, '--profile', 'planner'], {fail: /repeated|multiple/i});

  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
    'commit', '--allow-empty', '-qm', 'Fixture'], {cwd: project});
  const linked = join(dir, 'linked');
  execFileSync('git', ['worktree', 'add', '-q', '--detach', linked], {cwd: project});
  assert.equal(run(['inspect', ...primary], {cwd: linked}).binding.status, 'missing');
  run(['enable', ...primary, '--confirmed', candidate.scope], {cwd: linked, fail: /confirmation/i});

  file(join(project, enabled.binding.path), '{"unexpected":true}');
  assert.equal(run(['inspect', ...primary]).binding.status, 'conflict');
  run(['enable', ...primary, '--confirmed', candidate.scope], {fail: /conflict/i});
  assert.equal(readFileSync(join(project, enabled.binding.path), 'utf8'), '{"unexpected":true}');
});

test('Wizard rejects unsafe profiles and does not write through a linked workspace directory', t => {
  const {dir, project, run} = fixture(t);
  run(['inspect', '--agent', 'omp', '--profile', '../outside'], {fail: /profile/i});
  run(['inspect', '--agent', 'omp'], {vars: {PI_PROFILE: 'nul.txt'}, fail: /profile/i});
  const args = ['--agent', 'Codex'];
  const {scope} = run(['inspect', ...args]);
  const outside = join(dir, 'outside');
  mkdirSync(outside);
  symlinkSync(outside, join(project, '.overdrive'), 'dir');
  assert.equal(run(['inspect', ...args]).binding.status, 'conflict');
  run(['enable', ...args, '--confirmed', scope], {fail: /conflict/i});
  assert.ok(!existsSync(join(outside, 'multi-agent')));
});
