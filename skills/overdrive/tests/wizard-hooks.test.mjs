import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync,
  statSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const helper = fileURLToPath(new URL('../scripts/wizard-hooks.mjs', import.meta.url));
const workflow = fileURLToPath(new URL('../scripts/workflow.mjs', import.meta.url));

function fixture(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'overdrive-registration-')));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const cwd = join(dir, 'project');
  const home = join(dir, 'home');
  mkdirSync(cwd);
  mkdirSync(home);
  const env = {PATH: process.env.PATH, HOME: home, USERPROFILE: home};
  execFileSync('git', ['init', '-q', '--template='], {cwd, env});
  function write(path, data) {
    mkdirSync(dirname(path), {recursive: true});
    writeFileSync(path, data);
  }
  function run(args, {script = helper, fail, vars = {}} = {}) {
    const result = spawnSync(process.execPath, [script, ...args], {cwd, env: {...env, ...vars}, encoding: 'utf8'});
    if (fail) {
      assert.notEqual(result.status, 0, result.stdout);
      assert.match(result.stderr, fail);
      return;
    }
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  return {dir, cwd, write, run};
}

test('Codex and Claude Code merge their exact hook, preserve other settings, and reuse the registration', t => {
  const {cwd, write, run} = fixture(t);
  for (const [agent, relative, matcher] of [['codex', '.codex/hooks.json', '^apply_patch$'],
    ['claude-code', '.claude/settings.json', '^(Edit|Write|NotebookEdit)$']]) {
    const args = ['--agent', agent];
    const path = join(cwd, relative);
    assert.equal(run(['inspect', ...args]).status, 'missing');
    assert.ok(!existsSync(path));
    const before = {permissions: {allow: ['Read']}, hooks: {
      PreToolUse: [{matcher, hooks: [{type: 'command', command: 'existing-hook'}]}],
      Stop: [{hooks: [{type: 'command', command: 'keep-this-hook'}]}],
    }};
    write(path, JSON.stringify(before));
    chmodSync(path, 0o640);
    const preview = run(['preview', ...args]);
    assert.equal(readFileSync(path, 'utf8'), JSON.stringify(before));
    assert.equal(preview.changes[0].matcher, matcher);
    assert.equal(preview.session, 'unobserved');
    assert.equal(preview.enforcement, 'unverified');
    assert.equal(run(['apply', ...args, '--confirmed', preview.preview]).status, 'registered');
    const after = readFileSync(path, 'utf8');
    const merged = JSON.parse(after);
    assert.deepEqual(merged.hooks.PreToolUse[0].hooks.pop(), preview.changes[0].handler);
    assert.deepEqual(merged, before);
    assert.equal(statSync(path).mode & 0o777, 0o640);
    const same = run(['preview', ...args]);
    assert.equal(same.status, 'matching');
    assert.equal(run(['apply', ...args, '--confirmed', same.preview]).status, 'matching');
    assert.equal(readFileSync(path, 'utf8'), after);
  }
  const status = run(['status', 'unknown'], {script: workflow});
  assert.equal(status.guardrail.codexRegistered, true);
  assert.equal(status.guardrail.trust, 'unknown');
});

test('apply requires a fresh preview and preserves stale, conflicting, or linked settings', t => {
  const {cwd, dir, write, run} = fixture(t);
  const args = ['--agent', 'codex'];
  const path = join(cwd, '.codex/hooks.json');
  const preview = run(['preview', ...args]);
  run(['apply', ...args], {fail: /preview/i});
  assert.ok(!existsSync(path));
  write(path, '{"description":"new setting"}');
  run(['apply', ...args, '--confirmed', preview.preview], {fail: /preview/i});
  assert.equal(readFileSync(path, 'utf8'), '{"description":"new setting"}');
  const stale = {hooks: {PreToolUse: [{matcher: 'Read', hooks: [preview.changes[0].handler]}]}};
  write(path, JSON.stringify(stale));
  assert.equal(run(['inspect', ...args]).status, 'conflict');
  assert.equal(run(['status'], {script: workflow}).guardrail.codexRegistered, false);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), stale);
  rmSync(path);
  const outside = join(dir, 'external.json');
  write(outside, '{}');
  symlinkSync(outside, path);
  assert.equal(run(['preview', ...args]).status, 'conflict');
  assert.equal(readFileSync(outside, 'utf8'), '{}');
});

test('Claude Code can prepare a selected launch preset without touching default settings', t => {
  const {cwd, dir, run} = fixture(t);
  const settings = join(dir, 'standalone settings.json');
  const args = ['--agent', 'claude', '--settings', settings];
  const preview = run(['preview', ...args]);
  assert.deepEqual(preview.launchArgs, ['--settings', settings]);
  run(['apply', ...args, '--confirmed', preview.preview]);
  assert.equal(run(['inspect', ...args]).status, 'matching');
  assert.ok(!existsSync(join(cwd, '.claude')));
});

test('Pi and oh-my-pi return extension launch arguments without changing workspace files', t => {
  const {cwd, run} = fixture(t);
  for (const [agent, command, profile] of [['pi', 'pi', []], ['omp', 'omp', ['--profile', 'local']]]) {
    const args = ['--agent', agent, ...profile];
    const preview = run(['preview', ...args]);
    assert.equal(preview.status, 'launch-required');
    assert.deepEqual(preview.changes[0].argv.slice(0, -2), [command, ...profile]);
    assert.deepEqual(preview.launchArgs, ['--extension', preview.path]);
    assert.equal(run(['apply', ...args, '--confirmed', preview.preview]).status, 'launch-required');
  }
  for (const folder of ['.overdrive', '.omp', '.pi']) assert.ok(!existsSync(join(cwd, folder)));
});

test('Hermes harnesses enable the package plugin only in the selected profile', {skip: process.platform === 'win32'}, t => {
  const {dir, write, run} = fixture(t);
  const cli = join(dir, 'bin', 'hermes');
  write(cli, '#!/usr/bin/env node\n' +
    "require('node:fs').writeFileSync(process.env.HERMES_HOME + '/native-enable.json', JSON.stringify(process.argv.slice(2)));\n");
  chmodSync(cli, 0o755);
  const vars = {PATH: dirname(cli) + ':' + process.env.PATH};
  for (const agent of ['hermes', 'oh-my-hermes']) {
    const profile = join(dir, 'profiles', agent);
    const args = ['--agent', agent, '--config-dir', profile];
    const config = join(profile, 'config.yaml');
    const native = join(profile, 'native-enable.json');
    write(config, 'keep: existing\n');
    const stale = run(['preview', ...args], {vars});
    assert.ok(!existsSync(stale.path));
    write(config, 'keep: changed\n');
    run(['apply', ...args, '--confirmed', stale.preview], {vars, fail: /preview/i});
    assert.ok(!existsSync(native));
    const preview = run(['preview', ...args], {vars});
    assert.equal(run(['apply', ...args, '--confirmed', preview.preview], {vars}).status, 'enable-command-succeeded');
    assert.equal(realpathSync(preview.path), realpathSync(preview.changes[0].destination));
    assert.deepEqual(JSON.parse(readFileSync(native, 'utf8')),
      ['plugins', 'enable', '--no-allow-tool-override', 'overdrive-guardrail']);
    assert.equal(readFileSync(config, 'utf8'), 'keep: changed\n');
    assert.equal(run(['inspect', ...args], {vars}).status, 'linked');
  }
});
