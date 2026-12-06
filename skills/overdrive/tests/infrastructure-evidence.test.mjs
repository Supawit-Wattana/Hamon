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

test('records source-only Terraform inventory and explicit dependencies as sanitized AST evidence', async t => {
  const root = await workspace(t);
  await mkdir(join(root, 'stack/modules/child'), {recursive: true});
  await writeFile(join(root, 'stack/bucket.tf'), [
    '/* resource "example" "SECRET_COMMENT" {} */',
    'resource "aws_s3_bucket" "logs" {',
    '  bucket = "${format("SECRET_TEMPLATE_%s", var.name)}"',
    '  tags = { Example = "SECRET_VALUE" }',
    '  description = <<-DESCRIPTION',
    '    resource "example" "SECRET_HEREDOC" {}',
    '  DESCRIPTION',
    '  timeouts {',
    '    depends_on = [module.SECRET_NESTED]',
    '  }',
    '  depends_on = [',
    '    data.aws_caller_identity.current, # SECRET_DEPENDENCY_COMMENT',
    '    module.keys["SECRET_MODULE_KEY"],',
    '  ]',
    '}',
  ].join('\n'));
  await writeFile(join(root, 'stack/identity.tf'), [
    '// Existing identity',
    'data aws_caller_identity current {}',
    'variable resource { default = false }',
    'module data { source = "./modules/child" }',
  ].join('\n'));
  await writeFile(join(root, 'stack/modules/child/main.tf'), 'resource "example" "SECRET_CHILD" {}\n');
  const result = command(root, record, ['--stack', 'reports-staging', '--revision', 'source', '--source', 'stack']);
  assert.equal(result.status, 0, result.stderr);
  const saved = await readFile(join(root, evidencePath('source')), 'utf8');
  assert.doesNotMatch(saved, /SECRET_/);
  const snapshot = JSON.parse(saved);
  assert.deepEqual(snapshot.sources, {ast: 'stack'});
  assert.equal(snapshot.stateCount, null);
  assert.equal(snapshot.plan, null);
  assert.deepEqual(snapshot.resources, [{id: 'aws_s3_bucket.logs', path: 'stack/bucket.tf:2',
    provenance: {inventory: 'ast', dependencySource: 'ast', pathSource: 'ast'},
    dependencies: ['data.aws_caller_identity.current', 'module.keys']},
  {id: 'data.aws_caller_identity.current', path: 'stack/identity.tf:2',
    provenance: {inventory: 'ast', pathSource: 'ast'}}]);

  await rm(join(root, 'stack'), {recursive: true});
  const refreshed = command(root, refresh);
  assert.equal(refreshed.status, 0, refreshed.stderr);
  const [view] = (await model(root)).infrastructure;
  assert.equal(view.id, evidencePath('source'));
  assert.equal(view.fields.Verification, 'Plan and policy results unavailable.');
  assert.deepEqual(view.nodes.map(node => node.id), ['aws_s3_bucket.logs', 'data.aws_caller_identity.current']);
});

test('uses raw Terraform source as AST fallback behind plan and state evidence', async t => {
  const root = await workspace(t);
  await writeFile(join(root, 'main.tf'), [
    'resource "example" "deployed" { depends_on = [example.source] }',
    'resource "example" "planned" { depends_on = [example.source] }',
    'resource "example" "source" {}',
  ].join('\n'));
  await writeJson(root, 'state.tfstate', {version: 4, resources: [{type: 'example', name: 'deployed', mode: 'managed',
    instances: [{dependencies: ['example.state_dependency']}]}]});
  await writeJson(root, 'plan.json', {format_version: '1.2', resource_changes: [
    {address: 'example.planned', depends_on: ['example.plan_dependency'], change: {actions: ['create']}},
  ]});
  const result = command(root, record, ['--stack', 'reports-staging', '--revision', 'mixed',
    '--source', 'main.tf', '--state', 'state.tfstate', '--plan', 'plan.json']);
  assert.equal(result.status, 0, result.stderr);
  const snapshot = JSON.parse(await readFile(join(root, evidencePath('mixed')), 'utf8'));
  assert.deepEqual(snapshot.sources, {state: 'state.tfstate', plan: 'plan.json', ast: 'main.tf'});
  assert.deepEqual(snapshot.resources, [
    {id: 'example.deployed', path: 'main.tf:1', dependencies: ['example.state_dependency'],
      provenance: {inventory: 'state', dependencySource: 'state', pathSource: 'ast'}},
    {id: 'example.planned', path: 'main.tf:2', planned: 'Create', dependencies: ['example.plan_dependency'],
      provenance: {inventory: 'plan', dependencySource: 'plan', pathSource: 'ast'}},
    {id: 'example.source', path: 'main.tf:3', provenance: {inventory: 'ast', pathSource: 'ast'}},
  ]);
});

test('does not write a Terraform source revision when the input structure is incomplete', async t => {
  const root = await workspace(t);
  await writeFile(join(root, 'bad.tf'), 'resource "example" "bad" {\n  password = "SECRET_UNFINISHED\n');
  const result = command(root, record, ['--stack', 'reports-staging', '--revision', 'bad', '--source', 'bad.tf']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /bad\.tf:2/);
  assert.doesNotMatch(result.stderr, /SECRET_/);
  assert.ok(!existsSync(join(root, evidencePath('bad'))));
});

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

  await writeJson(root, 'plan-copy.json', plan);
  const duplicate = command(root, record, args.map(arg =>
    arg === 'v1' ? 'v2' : arg === 'plan.json' ? 'plan-copy.json' : arg));
  assert.equal(duplicate.status, 0, duplicate.stderr);
  assert.match(duplicate.stdout, /No material changes.*v1\.json/);
  await assert.rejects(readFile(join(root, evidencePath('v2'))), {code: 'ENOENT'});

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
