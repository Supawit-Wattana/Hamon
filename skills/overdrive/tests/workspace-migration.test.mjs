import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { git, proof, verifyProof } from '../scripts/evidence.mjs';

const helper = fileURLToPath(new URL('../scripts/workspace.mjs', import.meta.url));

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'overdrive migration ')));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  function write(path, contents) {
    const file = join(root, path);
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(file, contents);
  }
  return {root, write, read: path => readFileSync(join(root, path), 'utf8')};
}

function migrate(cwd) {
  return JSON.parse(execFileSync(process.execPath, [helper, 'migrate'], {cwd, encoding: 'utf8'}));
}

test('upgrades a legacy workspace from a subdirectory and preserves saved evidence and the Git index', t => {
  const {root, read, write} = fixture(t);
  git(root, 'init', '-q', '--template=');
  const ignore = '# Older workspace\r\n/scratch/\r\n/guardrail.json\r\n!/scratch/\r\n/custom';
  const review = '.overdrive/review/index.html';
  const road = '.overdrive/roadmap.md';
  const frozen = '.overdrive/evidence/roadmap-review/project/R1/index.html';
  const receipt = '.overdrive/evidence/workflow/T1.json';
  write('.overdrive/.gitignore', ignore);
  write(review, 'Old generated page');
  write('.overdrive/scratch/notes.txt', 'Keep scratch notes');
  write(road, 'Approved roadmap\n');
  const source = proof(root, road);
  const rule = {title: 'Gate', applies: 'Delivery', pass: 'Meets requirements', evidence: 'Test results',
    decider: 'Human', onFail: 'Revise'};
  const model = {title: 'Roadmap', summary: 'Existing roadmap', source: road, sourceProof: source,
    version: 'R1', state: 'proposed', git: {endpoint: 'worktree'}, decisions: [],
    tasks: [{id: 'T1', title: 'Task', summary: 'Deliver task', owner: 'Human', status: 'ready', priority: 'Normal',
      dependencies: [], acceptance: ['Works']}], gates: {approve: [rule], quality: [rule]}};
  write(frozen, '<script type="application/json" id="roadmap-data">' + JSON.stringify(model) + '</script>');
  const artifact = proof(root, frozen);
  const task = '.overdrive/tasks/T1.md';
  const saved = {
    [task]: '# Approved plan\n\n```overdrive-checkpoint\n' + JSON.stringify({schemaVersion: 1,
      stage: 'plan', status: 'pending', owner: 'Human', next: 'Review plan', workflow: receipt}) + '\n```\n',
    [road]: read(road),
    [receipt]: JSON.stringify({task: 'T1', roadmap: {id: 'R1', source, artifact, approval: {by: 'Human',
      reference: 'R1 acceptance', sha256: source.sha256, artifactSha256: artifact.sha256}}}),
    [frozen]: read(frozen),
    '.overdrive/evidence/roadmap-review/project/R2/index.html': 'Unrecognized snapshot\n',
    '.overdrive/evidence/recurrence/history/observation.json': '{"task":"T1"}\n',
    '.overdrive/guardrail.json': '{"task":"T1"}\n',
  };
  for (const [path, value] of Object.entries(saved)) write(path, value);
  const refs = Object.keys(saved).map(path => proof(root, path));
  git(root, 'add', '-f', '--', '.overdrive/scratch/notes.txt');
  const index = git(root, 'ls-files', '--stage');

  const result = migrate(join(root, '.overdrive', 'tasks'));
  assert.equal(result.workdir, root);
  assert.equal(result.review, join(root, review));
  assert.deepEqual(result.tracked, ['.overdrive/scratch/notes.txt']);
  const updatedIgnore = read('.overdrive/.gitignore');
  assert.ok(updatedIgnore.startsWith(ignore + '\r\n'));
  for (const path of ['scratch/', 'review/', 'guardrail.json', 'custom']) {
    git(root, 'check-ignore', '--no-index', '-q', '--', '.overdrive/' + path);
  }
  const html = read(review);
  const data = JSON.parse(html.match(/id="review-data">([^]*?)<\/script>/)[1]);
  assert.equal(data.currentTask.path, task);
  assert.equal(data.roadmap[0].status, 'Accepted');
  assert.ok(data.warnings.some(warning => warning.includes('project/R2/index.html')));
  assert.equal(result.warningCount, data.warnings.length);
  assert.deepEqual(result.warnings, data.warnings);
  for (const reference of refs) assert.equal(verifyProof(root, reference).toString(), saved[reference.path]);
  assert.equal(read('.overdrive/scratch/notes.txt'), 'Keep scratch notes');
  assert.deepEqual(git(root, 'ls-files', '--stage'), index);

  assert.deepEqual(migrate(root), result);
  assert.equal(read('.overdrive/.gitignore'), updatedIgnore);
  assert.equal(read(review), html);
});

test('creates missing workspace storage before Git exists and can be repeated', t => {
  const {root, read, write} = fixture(t);
  write('.overdrive/.gitignore', '/review/\n!/review/\n');
  assert.equal(migrate(root).workdir, root);
  assert.ok(existsSync(join(root, '.overdrive/tasks')));
  assert.ok(existsSync(join(root, '.overdrive/scratch')));
  const ignore = read('.overdrive/.gitignore');
  assert.ok(ignore.lastIndexOf('/review/') > ignore.lastIndexOf('!/review/') + 1);
  assert.deepEqual(migrate(root).tracked, []);
  assert.equal(read('.overdrive/.gitignore'), ignore);
});

test('prepares a new Git workspace for init and task adoption', t => {
  const {root, read} = fixture(t);
  git(root, 'init', '-q', '--template=');
  const result = JSON.parse(execFileSync(process.execPath, [helper, 'prepare'], {cwd: root, encoding: 'utf8'}));
  assert.equal(result.workdir, root);
  assert.deepEqual(result.tracked, []);
  assert.equal(read('.overdrive/.gitignore'), '/scratch/\n/review/\n/guardrail.json\n');
  assert.ok(!existsSync(join(root, '.overdrive', 'review')));
});

test('refuses a missing workspace or unsafe path without changing other workspace files', t => {
  const {root, read, write} = fixture(t);
  const fail = pattern => {
    const result = spawnSync(process.execPath, [helper, 'migrate'], {cwd: root, encoding: 'utf8'});
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, pattern);
  };
  fail(/no existing .*\.overdrive.*init/i);
  assert.ok(!existsSync(join(root, '.overdrive')));

  write('outside/index.html', 'Keep outside');
  symlinkSync(join(root, 'outside'), join(root, '.overdrive'));
  fail(/direct workspace directory/);
  rmSync(join(root, '.overdrive'));

  write('.overdrive/.gitignore', '# Keep\n');
  symlinkSync(join(root, 'outside'), join(root, '.overdrive', 'review'));
  fail(/direct workspace directory/);
  assert.equal(read('outside/index.html'), 'Keep outside');
  assert.equal(read('.overdrive/.gitignore'), '# Keep\n');
  assert.ok(!existsSync(join(root, '.overdrive/tasks')));
});
