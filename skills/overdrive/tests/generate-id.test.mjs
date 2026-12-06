import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/generate-id.mjs', import.meta.url));

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-generate-id-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));

  function run(...args) {
    return spawnSync(process.execPath, [script, ...args], {cwd, encoding: 'utf8'});
  }

  function id(...args) {
    const output = run(...args);
    assert.equal(output.status, 0, output.stderr);
    return output.stdout.trim();
  }

  function write(path, contents) {
    const filename = join(cwd, '.overdrive', path);
    mkdirSync(dirname(filename), {recursive: true});
    writeFileSync(filename, typeof contents === 'string' ? contents : JSON.stringify(contents));
    return filename;
  }

  return {cwd, run, id, write};
}

test('derives a filename-safe task ID from the exact stable key before a workspace exists', t => {
  const f = fixture(t);
  const args = ['task', '  Report: CSV export! ', '--key', 'report-csv-export'];
  assert.equal(f.id(...args), 'REPORT-CSV-EXPORT-A3AAACA5B556');
  assert.equal(f.id(...args), 'REPORT-CSV-EXPORT-A3AAACA5B556');
  assert.equal(existsSync(join(f.cwd, '.overdrive')), false);
});

test('generates a fresh UUID-based key when none is provided', t => {
  const f = fixture(t);
  const first = f.id('task', 'Report export');
  const second = f.id('task', 'Report export');
  assert.match(first, /^REPORT-EXPORT-[A-F0-9]{12}$/);
  assert.match(second, /^REPORT-EXPORT-[A-F0-9]{12}$/);
  assert.notEqual(first, second);
});

test('checks legacy checkpoint filenames without altering their spelling or contents', t => {
  const f = fixture(t);
  const file = f.write('tasks/Report-Csv-Export-a3aaaca5b556.md', '# Imported checkpoint\n');
  const args = ['task', 'Report CSV export', '--key', 'report-csv-export'];
  assert.equal(f.id(...args), 'REPORT-CSV-EXPORT-7AF05089B6AE');
  assert.equal(f.id(...args), 'REPORT-CSV-EXPORT-7AF05089B6AE');
  assert.equal(readFileSync(file, 'utf8'), '# Imported checkpoint\n');
});

test('checks task IDs in canonical roadmaps, historical snapshots, and workflow records', t => {
  const f = fixture(t);
  f.write('evidence/roadmap-review/prior/R9-draft-2/roadmap.json', {
    version: 'R9', tasks: [{id: 'card-1a7fcac624b1'}],
  });
  f.write('evidence/roadmap-review/legacy/R8/index.html',
    '<script type="application/json" id="roadmap-data">' +
    JSON.stringify({version: 'R8', tasks: [{id: 'CaRd-D2CE47FA42F5'}]}) + '</script>');
  f.write('evidence/workflow/old-workflow.json', {task: 'card-bf5e5d49c604', plan: {id: 'P1'}});
  assert.equal(f.id('task', 'Card', '--key', 'prior-card'), 'CARD-A98760E5E707');
  assert.equal(f.id('task', 'Card', '--key', 'legacy-card'), 'CARD-D75FAABB8721');
  assert.equal(f.id('task', 'Card', '--key', 'workflow-only'), 'CARD-1FC976AD8D18');
});

test('checks IDs already assigned in the pending authoring batch', t => {
  const f = fixture(t);
  assert.equal(f.id('task', 'Card', '--key', 'pending-card', '--used', 'card-0a3a37ccdbec',
    '--used', 'legacy.ID'), 'CARD-5F4760CD42E3');
});

test('uses caller-supplied IDs as the whole scope for a document identifier', t => {
  const f = fixture(t);
  f.write('tasks/Card-0a3a37ccdbec.json', {});
  assert.equal(f.id('scoped', 'Card', '--key', 'pending-card'), 'CARD-0A3A37CCDBEC');
  assert.equal(f.id('scoped', 'Card', '--key', 'pending-card', '--used', 'card-0a3a37ccdbec'), 'CARD-5F4760CD42E3');
});

test('scopes roadmap version collisions to a case-insensitive stream', t => {
  const f = fixture(t);
  const version = 'r1-10597a6a178e';
  f.write(`evidence/roadmap-review/Reports/${version}-draft-1/roadmap.json`, {version, tasks: []});
  assert.equal(f.id('roadmap', 'reports', 'R1', '--key', 'roadmap:reports:1'), 'R1-729DE441FBBA');
  assert.equal(f.id('roadmap', 'payments', 'R1', '--key', 'roadmap:reports:1'), 'R1-10597A6A178E');
});

test('checks accepted roadmap IDs even when their original snapshot is missing', t => {
  const f = fixture(t);
  const version = 'r1-10597a6a178e';
  f.write(`evidence/roadmap-review/reports/${version}-approval.json`, {id: version});
  assert.equal(f.id('roadmap', 'reports', 'R1', '--key', 'roadmap:reports:1'), 'R1-729DE441FBBA');
});

test('finds a historical roadmap version in a workflow by the referenced stream', t => {
  const f = fixture(t);
  f.write('evidence/workflow/historical-2025.json', {roadmap: {id: 'r1-10597a6a178e',
    artifact: {path: '.overdrive/evidence/roadmap-review/Reports/older-round/index.html'}}});
  assert.equal(f.id('roadmap', 'reports', 'R1', '--key', 'roadmap:reports:1'), 'R1-729DE441FBBA');
});

test('scopes plan versions to the task identity recorded in the workflow', t => {
  const f = fixture(t);
  f.write('evidence/workflow/historical-2025.json', {task: 'Pay-42', plan: {id: 'p1-8043e97c6f5f'}});
  assert.equal(f.id('plan', 'PAY-42', 'P1', '--key', 'task:PAY-42:plan:1'), 'P1-E83663B2593F');
  assert.equal(f.id('plan', 'PAY-43', 'P1', '--key', 'task:PAY-42:plan:1'), 'P1-8043E97C6F5F');
});

test('checks plan source directories left by an incomplete publication', t => {
  const f = fixture(t);
  f.write('evidence/plan-source/Pay-42/p1-8043e97c6f5f/old-source.json', {});
  assert.equal(f.id('plan', 'PAY-42', 'P1', '--key', 'task:PAY-42:plan:1'), 'P1-E83663B2593F');
});

test('accepts a filename-safe revision prefix from the project scheme', t => {
  const f = fixture(t);
  assert.equal(f.id('plan', 'PAY-42', 'Release_2.0', '--key', 'Plan-v2'), 'Release_2.0-9A8CEC3C8FDB');
});

test('rejects an empty task slug and unsafe scope paths', t => {
  const f = fixture(t);
  for (const [args, message] of [
    [['task', '請求書'], /ASCII/],
    [['roadmap', '../reports', 'R1'], /filename-safe/],
    [['plan', '../PAY-42', 'P1'], /filename-safe/],
    [['task', 'Reports', '--key', ' '], /creation key/],
  ]) {
    const output = f.run(...args);
    assert.equal(output.status, 1, output.stderr);
    assert.equal(output.stdout, '');
    assert.match(output.stderr, message);
  }
});
