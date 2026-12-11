import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { git, proof, verifyProof } from '../scripts/evidence.mjs';

import {canonicalWorkspacePath, storageRelative, workspaceJoin} from '../scripts/workspace-paths.mjs';

const helper = fileURLToPath(new URL('../scripts/workspace.mjs', import.meta.url));

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'overdrive migration ')));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  function write(path, contents) {
    const file = join(root, path);
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(file, contents);
  }
  return {root, write, read: path => readFileSync(workspaceJoin(root, path), 'utf8')};
}

function workspaceCommand(cwd, mode = 'migrate') {
  return JSON.parse(execFileSync(process.execPath, [helper, mode], {cwd, encoding: 'utf8'}));
}

function checkExistingWorkspace(t, mode) {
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
  const missingChecks = '.overdrive/evidence/workflow/T1-checks.json';
  const saved = {
    [task]: '# Approved plan\n\n```overdrive-checkpoint\n' + JSON.stringify({schemaVersion: 1,
      stage: 'plan', status: 'pending', owner: 'Human', next: 'Review plan', workflow: receipt, checks: missingChecks}) + '\n```\n',
    [road]: read(road),
    [receipt]: JSON.stringify({task: 'T1', roadmap: {id: 'R1', source, artifact, approval: {by: 'Human',
      reference: 'R1 acceptance', sha256: source.sha256, artifactSha256: artifact.sha256}}}),
    [frozen]: read(frozen),
    '.overdrive/evidence/roadmap-review/project/R2/index.html': 'Unrecognized snapshot\n',
    '.overdrive/evidence/recurrence/history/observation.json': '{"task":"T1"}\n',
    // Active sessions must be released before storage migration.
    ...(mode === 'init' ? {'.overdrive/guardrail.json': '{"task":"T1"}\n'} : {}),
  };
  for (const [path, value] of Object.entries(saved)) write(path, value);
  const refs = Object.keys(saved).map(path => proof(root, path));
  git(root, 'add', '-f', '--', '.overdrive/scratch/notes.txt');
  const index = git(root, 'ls-files', '--stage');

  const subdirectory = join(root, '.overdrive', 'tasks');
  const result = workspaceCommand(subdirectory, mode);
  assert.equal(result.workdir, root);
  assert.equal(result.review, workspaceJoin(root, review));
  assert.ok(!existsSync(join(subdirectory, '.overdrive')));
  assert.deepEqual(result.tracked, mode === 'migrate' ? [] : ['.overdrive/scratch/notes.txt']);
  const updatedIgnore = read('.overdrive/.gitignore');
  assert.ok(updatedIgnore.startsWith(ignore + '\r\n'));
  for (const path of mode === 'migrate' ? ['scratch/', 'review/', 'runtime/', 'custom'] : ['scratch/', 'review/', 'guardrail.json', 'multi-agent/', 'custom']) {
    git(root, 'check-ignore', '--no-index', '-q', '--', (mode === 'migrate' ? '.hamon/' : '.overdrive/') + path);
  }
  const html = read(review);
  const data = JSON.parse(html.match(/id="review-data">([^]*?)<\/script>/)[1]);
  assert.equal(data.currentTask.path, storageRelative(root, task));
  assert.equal(data.roadmap[0].status, 'Accepted');
  assert.ok(data.warnings.some(warning => warning.includes('project/R2/index.html')));
  assert.ok(data.warnings.some(warning => warning.includes('Checks receipt is missing.') &&
    warning.includes(missingChecks) && warning.includes('Owner Human')));
  assert.equal(result.warningCount, data.warnings.length);
  assert.deepEqual(result.warnings, data.warnings);
  for (const reference of refs) assert.equal(verifyProof(root, reference).toString(), saved[reference.path]);
  assert.ok(!existsSync(workspaceJoin(root, missingChecks)));
  assert.equal(read('.overdrive/scratch/notes.txt'), 'Keep scratch notes');
  assert.deepEqual(git(root, 'ls-files', '--stage'), index);

  const repeated = workspaceCommand(root, mode);
  for (const key of ['workdir', 'review', 'tracked', 'warnings', 'warningCount', 'version']) assert.deepEqual(repeated[key], result[key]);
  assert.equal(read('.overdrive/.gitignore'), updatedIgnore);
  assert.equal(read(review), html);
}

test('migrate preserves saved evidence and the Git index from a subdirectory', t => checkExistingWorkspace(t, 'migrate'));

test('init resolves existing evidence from the worktree and reports missing receipts', t => checkExistingWorkspace(t, 'init'));

test('creates missing workspace storage before Git exists and can be repeated', t => {
  const {root, read, write} = fixture(t);
  write('.overdrive/.gitignore', '/review/\n!/review/\n');
  assert.equal(workspaceCommand(root).workdir, root);
  assert.ok(existsSync(workspaceJoin(root, '.overdrive/tasks')));
  assert.ok(existsSync(workspaceJoin(root, '.overdrive/scratch')));
  const ignore = read('.overdrive/.gitignore');
  assert.ok(ignore.lastIndexOf('/review/') > ignore.lastIndexOf('!/review/') + 1);
  assert.deepEqual(workspaceCommand(root).tracked, []);
  assert.equal(read('.overdrive/.gitignore'), ignore);
});

test('init generates the initial review in a new workspace before Git exists', t => {
  const {root, read} = fixture(t);
  const result = workspaceCommand(root, 'init');
  assert.equal(result.review, join(root, '.hamon/review/index.html'));
  assert.deepEqual(result.warnings, []);
  assert.equal(/<title>(.*?)<\/title>/.exec(read('.overdrive/review/index.html'))?.[1], 'Hamon Review');
  assert.deepEqual(readdirSync(join(root, '.hamon/evidence')), []);
});

test('init reports a conflicting evidence folder and loads the other saved history', t => {
  const {root, write, read} = fixture(t);
  const workflow = '.overdrive/evidence/workflow';
  const road = '.overdrive/evidence/roadmap-review/reports/R1/index.html';
  write(workflow, 'Legacy evidence manifest');
  const rule = {title: 'Review', applies: 'Delivery', pass: 'Pass', evidence: 'Receipt', decider: 'Owner', onFail: 'Revise'};
  write(road, '<script type="application/json" id="roadmap-data">' + JSON.stringify({
    version: 'R1', title: 'Reports', summary: 'Saved roadmap', source: '.overdrive/roadmap.md', state: 'proposed',
    git: {endpoint: 'worktree'}, decisions: [], tasks: [], gates: {approve: [rule], quality: [rule]},
  }) + '</script>');
  const result = workspaceCommand(root, 'init');
  const data = JSON.parse(read('.overdrive/review/index.html').match(/id="review-data">([^]*?)<\/script>/)[1]);
  assert.equal(data.roadmap[0].id, storageRelative(root, road));
  assert.ok(data.warnings.some(warning => warning.includes(canonicalWorkspacePath(workflow))));
  assert.equal(result.warningCount, data.warnings.length);
  assert.equal(read(workflow), 'Legacy evidence manifest');
});

test('prepares a new Git workspace for init and task adoption', t => {
  const {root, read} = fixture(t);
  git(root, 'init', '-q', '--template=');
  const result = JSON.parse(execFileSync(process.execPath, [helper, 'prepare'], {cwd: root, encoding: 'utf8'}));
  assert.equal(result.workdir, root);
  assert.deepEqual(result.tracked, []);
  assert.equal(read('.hamon/.gitignore'), '/scratch/\n/review/\n/runtime/\n');
  assert.ok(!existsSync(join(root, '.hamon', 'review', 'index.html')));
});

test('refuses unsafe workspace storage while unsafe audit paths remain nonblocking', t => {
  const {root, read, write} = fixture(t);
  const fail = pattern => {
    const result = spawnSync(process.execPath, [helper, 'migrate'], {cwd: root, encoding: 'utf8'});
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, pattern);
  };
  fail(/no existing .*\.hamon.*init/i);
  assert.ok(!existsSync(join(root, '.overdrive')));

  write('outside/index.html', 'Keep outside');
  symlinkSync(join(root, 'outside'), join(root, '.overdrive'));
  fail(/direct workspace (?:directory|roots)/);
  rmSync(join(root, '.overdrive'));

  write('.overdrive/.gitignore', '# Keep\n');
  symlinkSync(join(root, 'outside'), join(root, '.overdrive', 'review'));
  // Reading an existing legacy workspace keeps unsafe generated audit paths nonblocking;
  // explicit storage migration rejects symlinks before copying any source files.
  fail(/symlink|direct/i);
  const migrated = workspaceCommand(root, 'init');
  assert.equal(migrated.version.status, 'older');
  assert.ok(migrated.auditWarnings.some(message => /direct workspace directory/i.test(message)));
  assert.equal(read('outside/index.html'), 'Keep outside');
  assert.ok(read('.overdrive/.gitignore').startsWith('# Keep\n'));
  assert.ok(existsSync(workspaceJoin(root, '.overdrive/tasks')));
});

test('workspace version inspection is read-only and init records a completed setup', t => {
  const {root, read} = fixture(t);
  const initial = workspaceCommand(root, 'inspect');
  assert.equal(initial.version.status, 'missing');
  assert.equal(initial.version.workspace, null);
  assert.ok(!existsSync(join(root, '.overdrive')));

  const result = workspaceCommand(root, 'init');
  assert.equal(result.version.status, 'current');
  assert.equal(result.version.workspace, initial.version.supported);
  assert.deepEqual(JSON.parse(read(result.version.path)), {schemaVersion: initial.version.supported});
  assert.deepEqual(workspaceCommand(root, 'inspect').version, result.version);
});

test('legacy workspace detection leaves records intact and migration records its layout version', t => {
  const {root, read, write} = fixture(t);
  const task = '.overdrive/tasks/T1.md';
  write(task, '# Saved task\n');
  const before = workspaceCommand(root, 'inspect').version;
  assert.equal(before.status, 'legacy');
  assert.equal(before.workspace, null);
  assert.ok(!existsSync(join(root, before.path)));
  assert.ok(!existsSync(join(root, '.overdrive/review')));
  assert.equal(workspaceCommand(root, 'prepare').version.status, 'legacy');
  assert.ok(!existsSync(join(root, before.path)));

  const after = workspaceCommand(root).version;
  assert.equal(after.status, 'current');
  assert.equal(after.workspace, before.supported);
  assert.equal(read(task), '# Saved task\n');
});

test('newer and invalid workspace versions block setup writes', t => {
  const {root, read, write} = fixture(t);
  const review = '.overdrive/review/index.html';
  write(review, 'Keep the existing viewer');
  const {path, supported} = workspaceCommand(root, 'inspect').version;
  for (const [contents, status, message] of [
    [JSON.stringify({schemaVersion: supported + 1}), 'newer', /newer.*supported/i],
    ['{"schemaVersion":', 'invalid', /workspace(?:\.json| version)/i],
  ]) {
    write(path, contents);
    assert.equal(workspaceCommand(root, 'inspect').version.status, status);
    for (const mode of ['init', 'prepare', 'migrate']) {
      const result = spawnSync(process.execPath, [helper, mode], {cwd: root, encoding: 'utf8'});
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, message);
      assert.equal(read(path), contents);
      assert.equal(read(review), 'Keep the existing viewer');
      assert.ok(!existsSync(join(root, '.overdrive/.gitignore')));
      assert.ok(!existsSync(join(root, '.overdrive/tasks')));
      assert.ok(!existsSync(join(root, '.overdrive/scratch')));
    }
  }

  rmSync(join(root, path));
  write('outside.json', JSON.stringify({schemaVersion: supported}));
  symlinkSync(join(root, 'outside.json'), join(root, path));
  assert.equal(workspaceCommand(root, 'inspect').version.status, 'invalid');
  const result = spawnSync(process.execPath, [helper, 'migrate'], {cwd: root, encoding: 'utf8'});
  assert.equal(result.status, 1, result.stderr);
  assert.equal(read('outside.json'), JSON.stringify({schemaVersion: supported}));
  assert.equal(read(review), 'Keep the existing viewer');
});

test('an overlapping setup leaves the workspace version and review for the current writer', t => {
  const {root, read, write} = fixture(t);
  write('.overdrive/review/index.html', 'Keep the existing viewer');
  mkdirSync(join(root, '.overdrive/scratch/.workspace-setup-lock'), {recursive: true});
  const result = spawnSync(process.execPath, [helper, 'init'], {cwd: root, encoding: 'utf8'});
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /setup.*in progress/i);
  assert.equal(workspaceCommand(root, 'inspect').version.status, 'legacy');
  assert.equal(read('.overdrive/review/index.html'), 'Keep the existing viewer');
  assert.ok(!existsSync(join(root, '.overdrive/.gitignore')));
});
