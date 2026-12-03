import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const doctor = fileURLToPath(new URL('../scripts/wizard-doctor.mjs', import.meta.url));
const hooks = fileURLToPath(new URL('../scripts/wizard-hooks.mjs', import.meta.url));
const task = 'REPORT-CSV-928AB4095AD8';

function fixture(t, git = true) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'overdrive-doctor-')));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  if (git) execFileSync('git', ['init', '-q', '--template='], {cwd: root});
  const run = (script, ...args) => JSON.parse(
    execFileSync(process.execPath, [script, ...args], {cwd: root, encoding: 'utf8'}));
  function write(path, value) {
    const file = join(root, path);
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(file, value);
  }
  function initialize() {
    for (const path of ['.overdrive/tasks', '.overdrive/scratch']) mkdirSync(join(root, path), {recursive: true});
  }
  return {root, run, write, initialize};
}

test('doctor describes a fresh worktree and suggests init without creating project files', t => {
  const {root, run} = fixture(t);
  const report = run(doctor, '--agent', 'codex');
  assert.equal(report.worktree, root);
  assert.equal(report.gitWorktree, 'first-commit');
  assert.equal(report.workspace.tasks, 'missing');
  assert.equal(report.skill.installation, 'unmanaged');
  assert.deepEqual(report.skill.missingOrInvalid, []);
  assert.equal(report.registration.enforcement, 'unverified');
  assert.equal(report.instructions.status, 'missing-file');
  assert.equal(report.next.command, '$overdrive init');
  for (const path of ['.overdrive', '.codex', 'AGENTS.md']) assert.ok(!existsSync(join(root, path)));
});

test('doctor inspects a directory before Git exists and never assumes a live harness', t => {
  const {root, run} = fixture(t, false);
  const report = run(doctor);
  assert.equal(report.worktree, root);
  assert.equal(report.gitWorktree, 'missing-worktree');
  assert.equal(report.agent, null);
  assert.equal(report.registration, null);
  assert.equal(report.checkpoint, null);
  assert.equal(report.next.command, '$overdrive init');
});

test('doctor reports the saved task owner and pause before suggesting further work', t => {
  const {root, run, write, initialize} = fixture(t);
  initialize();
  const body = '# CSV report\n\n```overdrive-checkpoint\n' + JSON.stringify({
    schemaVersion: 2, stage: 'plan', status: 'paused', owner: 'Roadmap reviewer',
    next: 'Approve the exact date-range plan.', blocker: 'Waiting on Approve.',
  }) + '\n```\n';
  const path = '.overdrive/tasks/' + task + '.md';
  write(path, body);
  const report = run(doctor, '--task', task);
  assert.equal(report.checkpoint.task.stage, 'plan');
  assert.equal(report.checkpoint.task.blocker, 'Waiting on Approve.');
  assert.deepEqual(report.next, {owner: 'Roadmap reviewer', message: 'Approve the exact date-range plan.',
    command: '$overdrive status ' + task});
  assert.equal(readFileSync(join(root, path), 'utf8'), body);
  assert.equal(run(doctor, '--task', 'UNKNOWN').next.command, '$overdrive status');
});

test('doctor distinguishes a matching Codex registration from live trust and enforcement', t => {
  const {run, write, initialize} = fixture(t);
  initialize();
  write('.overdrive/guardrail-policy.json',
    '{"required":true,"test_patterns":["tests/*"],"production_patterns":["src/*"]}');
  const args = ['--agent', 'codex'];
  const {preview} = run(hooks, 'preview', ...args);
  run(hooks, 'apply', ...args, '--confirmed', preview);
  const unknown = run(doctor, ...args);
  assert.equal(unknown.guardrail.state, 'required-idle');
  assert.equal(unknown.registration.status, 'matching');
  assert.equal(unknown.guardrail.trust, 'unknown');
  assert.equal(unknown.next.command, '/hooks');
  const trusted = run(doctor, ...args, '--trust', 'trusted');
  assert.equal(trusted.guardrail.trust, 'trusted');
  assert.equal(trusted.registration.enforcement, 'unverified');
  assert.equal(trusted.next.command, '$overdrive groom <request>');
});
