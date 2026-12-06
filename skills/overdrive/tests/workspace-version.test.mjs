import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

function workspace(t) {
  const root = mkdtempSync(join(tmpdir(), 'overdrive-layout-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  execFileSync('git', ['init', '-q', '--template='], {cwd: root});
  const run = (script, ...args) => spawnSync(process.execPath,
    [fileURLToPath(new URL(`../scripts/${script}.mjs`, import.meta.url)), ...args], {cwd: root, encoding: 'utf8'});
  const init = run('workspace', 'init');
  assert.equal(init.status, 0, init.stderr);
  const path = relative => join(root, '.overdrive', relative);
  const snapshot = () => readdirSync(path(''), {recursive: true, withFileTypes: true})
    .filter(entry => entry.isFile()).map(entry => {
      const filename = join(entry.parentPath, entry.name);
      return [filename, readFileSync(filename, 'utf8')];
    }).sort(([left], [right]) => left.localeCompare(right));
  return {run, path, snapshot};
}

test('Doctor and durable writers agree on incompatible workspace layouts', async t => {
  for (const [name, marker, message] of [
    ['newer', '{"schemaVersion":999}', /newer than supported/],
    ['invalid', '{"schemaVersion":0}', /restore a valid marker/i],
  ]) {
    await t.test(name, t => {
      const f = workspace(t);
      writeFileSync(f.path('workspace.json'), marker);
      writeFileSync(f.path('scratch/checkpoint.json'), JSON.stringify({expected: null, checkpoint: {
        schemaVersion: 3, stage: 'groom', status: 'pending', owner: 'Fixture owner', next: 'Confirm the request',
      }}));
      const before = f.snapshot();
      const inspect = JSON.parse(f.run('workspace', 'inspect').stdout);
      assert.equal(inspect.version.status, name);
      const doctor = JSON.parse(f.run('wizard-doctor').stdout);
      assert.deepEqual(doctor.workspace.version, inspect.version);
      assert.match(doctor.next.message, message);
      assert.ok(doctor.issues.some(issue => message.test(issue)));
      const id = 'CSV-DATE-RANGE-1F23F664AF9F';
      for (const [script, ...args] of [
        ['workspace', 'init'],
        ['workspace-review', 'refresh'],
        ['workspace-review', 'update', 'checkpoint', id, '.overdrive/scratch/checkpoint.json'],
        ['workspace-review', 'update', 'plan', '.overdrive/scratch/checkpoint.json'],
        ['workflow', 'save-checkpoint', id, '.overdrive/scratch/checkpoint.json'],
        ['workflow', 'roadmap-accept', 'roadmap.html', '.overdrive/scratch/checkpoint.json'],
        ['workflow', 'plan-approve', '.overdrive/evidence/workflow/plan.json', '.overdrive/scratch/checkpoint.json'],
        ['workflow', 'approval', '.overdrive/scratch/checkpoint.json'],
        ['design-evidence', 'record', id, 'D1', 'input.json'],
        ['infrastructure-evidence', '--stack', 'reporting', '--revision', 'I1', '--ast', 'input.json'],
      ]) {
        const result = f.run(script, ...args);
        assert.equal(result.status, 1, [script, ...args].join(' '));
        assert.match(result.stderr, message, [script, ...args].join(' '));
      }
      assert.equal(f.run('workflow', 'checkpoint', id).status, 0, 'saved state is inspectable');
      assert.deepEqual(f.snapshot(), before);
    });
  }
});

test('Doctor reports the current and legacy layout without recording a missing marker', t => {
  const f = workspace(t);
  assert.equal(JSON.parse(f.run('wizard-doctor').stdout).workspace.version.status, 'current');
  rmSync(f.path('workspace.json'));
  const before = f.snapshot();
  assert.equal(JSON.parse(f.run('wizard-doctor').stdout).workspace.version.status, 'legacy');
  assert.deepEqual(f.snapshot(), before);
});
