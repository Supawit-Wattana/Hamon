import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { embeddedSnapshot } from '../scripts/evidence.mjs';

const record = fileURLToPath(new URL('../scripts/infrastructure-evidence.mjs', import.meta.url));
const refresh = fileURLToPath(new URL('../scripts/workspace-review.mjs', import.meta.url));
const evidencePath = revision => `.overdrive/evidence/infrastructure-review/reports-staging/${revision}.json`;

async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), 'overdrive-infrastructure-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  return root;
}

function command(root, script, args = []) {
  return spawnSync(process.execPath, [script, ...args], {cwd: root, encoding: 'utf8'});
}

function writeJson(root, path, value) {
  return writeFile(join(root, path), JSON.stringify(value));
}

async function model(root) {
  return embeddedSnapshot(await readFile(join(root, '.overdrive/review/index.html')), 'review-data');
}

test('records reviewable Terraform history and rebuilds it after deleting the raw sources', async t => {
  const root = await workspace(t);
  const address = 'aws_s3_bucket.logs["SECRET_INSTANCE_KEY"]';
  const change = {actions: ['update'], before: {password: 'SECRET_BEFORE'}, after: {password: 'SECRET_AFTER'},
    before_sensitive: {password: true}, after_sensitive: {password: true}};
  const plan = {format_version: '1.2', resource_changes: [{address, change}],
    output_changes: {bucket: {actions: ['create'], after: 'SECRET_OUTPUT'}},
    checks: [{address: {to_display: 'check.bucket'}, instances: [{address: {to_display: address}, status: 'fail',
      problems: [{message: 'SECRET_DIAGNOSTIC'}]}]}], variables: {password: {value: 'SECRET_VARIABLE'}}};
  await writeJson(root, 'plan.json', plan);
  await writeJson(root, 'state.tfstate', {version: 4, resources: [{type: 'aws_s3_bucket', name: 'logs', mode: 'managed',
    instances: [{index_key: 'SECRET_INSTANCE_KEY', dependencies: ['aws_kms_key.logs'], attributes: {secret: 'SECRET_STATE'}}]}]});
  await writeJson(root, 'code.json', {resources: [{address: 'aws_s3_bucket.logs', file: 'stacks/bucket.tf', line: 7,
    dependencies: ['aws_iam_role.ast_only']}]});
  const args = ['--stack', 'reports-staging', '--revision', 'v1', '--state', 'state.tfstate', '--plan', 'plan.json', '--ast', 'code.json'];
  const v1 = command(root, record, args);
  assert.equal(v1.status, 0, v1.stderr);
  const saved = await readFile(join(root, evidencePath('v1')), 'utf8');
  assert.doesNotMatch(saved, /SECRET_|[0-9a-f]{64}|planAttributes/);
  const replay = command(root, record, args);
  assert.equal(replay.status, 0, replay.stderr);
  assert.equal(await readFile(join(root, evidencePath('v1')), 'utf8'), saved);

  plan.resource_changes[0].change.actions = ['delete'];
  await writeJson(root, 'plan.json', plan);
  const collision = command(root, record, args);
  assert.equal(collision.status, 1, collision.stderr);
  assert.deepEqual(await readFile(join(root, evidencePath('v1')), 'utf8'), saved);
  args[3] = 'v2';
  const v2 = command(root, record, args);
  assert.equal(v2.status, 0, v2.stderr);

  await Promise.all(['state.tfstate', 'plan.json', 'code.json', '.overdrive/review/index.html'].map(path => rm(join(root, path))));
  const rebuilt = command(root, refresh);
  assert.equal(rebuilt.status, 0, rebuilt.stderr);
  const [latest, earlier] = (await model(root)).infrastructure;
  assert.equal(latest.id, evidencePath('v2'));
  assert.equal(earlier.id, evidencePath('v1'));
  assert.equal(latest.scope, 'reports-staging');
  assert.equal(latest.nodes.length, 1);
  assert.deepEqual(latest.nodes[0].provenance, {inventory: 'state', dependencySource: 'state', pathSource: 'ast'});
  assert.deepEqual(latest.nodes[0].dependencies, ['aws_kms_key.logs']);
  assert.equal(latest.nodes[0].path, 'stacks/bucket.tf:7');
  assert.equal(latest.nodes[0].planned, 'Destroy');
  assert.equal(latest.fields['Planned changes'], '0 to add, 0 to change, 1 to destroy, 1 output change');
  assert.match(latest.fields['Resource actions'], /Destroy/);
  assert.match(earlier.fields['Resource actions'], /Update in place/);
  assert.deepEqual(latest.testCases, [{name: latest.nodes[0].id, status: 'Failed', detail: '1 reported problem'}]);
  assert.deepEqual(latest.sources, {state: 'state.tfstate', plan: 'plan.json', ast: 'code.json'});
  assert.doesNotMatch(await readFile(join(root, '.overdrive/review/index.html'), 'utf8'), /SECRET_/);
});

test('keeps invalid evidence out of the page and rejects escaping evidence paths', async t => {
  const root = await workspace(t);
  const folder = join(root, '.overdrive/evidence/infrastructure-review/reports-staging');
  await mkdir(folder, {recursive: true});
  await writeJson(root, evidencePath('bad'), {schemaVersion: 1, state: {value: 'SECRET_IGNORED'}});
  await writeJson(root, 'ast.json', {resources: [{address: 'aws_s3_bucket.logs'}]});
  const rejected = command(root, record, ['--stack', '../outside', '--revision', 'v1', '--ast', 'ast.json']);
  assert.equal(rejected.status, 1, rejected.stderr);
  assert.match(rejected.stderr, /stack/i);
  assert.ok(!existsSync(join(root, '.overdrive/evidence/outside')));
  const rebuilt = command(root, refresh);
  assert.equal(rebuilt.status, 0, rebuilt.stderr);
  const data = await model(root);
  assert.deepEqual(data.infrastructure, []);
  assert.ok(data.warnings.some(warning => warning.includes(evidencePath('bad'))));
  assert.doesNotMatch(await readFile(join(root, '.overdrive/review/index.html'), 'utf8'), /SECRET_/);
});
