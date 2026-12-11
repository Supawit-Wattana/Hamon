import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { proof } from '../scripts/evidence.mjs';
import { prepareContext, sendContext } from '../scripts/worker-context.mjs';

const rootScript = fileURLToPath(new URL('../scripts/workflow.mjs', import.meta.url));
const contextScript = fileURLToPath(new URL('../scripts/worker-context.mjs', import.meta.url));
const task = 'CSV-DATE-RANGE-928AB4095AD8';
const taskPath = `.overdrive/tasks/` + task + '.md';
const requestPath = '.overdrive/scratch/context-request.json';
const policyPath = '.overdrive/context-policy.json';
const contract = 'docs/export.md';
const tests = 'tests/export.test.ts';
const endpoint = 'https://cloud.example/v1/chat/completions';

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'overdrive-worker-context-')));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  execFileSync('git', ['init', '-q', '--template='], {cwd: root});
  function write(path, body) {
    const absolute = join(root, path);
    mkdirSync(dirname(absolute), {recursive: true});
    writeFileSync(absolute, body);
  }
  function checkpoint(extra = {}) {
    const saved = {schemaVersion: 2, stage: 'review', status: 'in-progress', candidate: 'a'.repeat(64), ...extra};
    write(taskPath, '# CSV date-range review\n\n## Context sources\n\n- [Boundary behavior](../../docs/export.md)\n\n' +
      '```overdrive-checkpoint\n' + JSON.stringify(saved) + '\n```\n');
  }
  const route = {mode: 'cloud', harness: 'oh-my-pi', profile: 'review', provider: 'fixture-provider', model: 'review-model', endpoint};
  const request = {task, stage: 'review', role: 'reviewer', route, maxInputBytes: 500,
    assignment: 'Check CSV date-range boundaries. Return findings.',
    sources: [{path: contract, excerpt: 'Both dates are inclusive.'},
      {path: tests, excerpt: 'Same-day and both boundary cases passed.'}]};
  const grant = {role: 'reviewer', provider: route.provider, model: route.model, endpoint,
    sources: [contract, tests], maxInputBytes: 500, keyEnv: 'OVERDRIVE_FIXTURE_KEY'};
  function save(requestBody = request) { write(requestPath, JSON.stringify(requestBody)); }
  function policy(grants = [grant]) { write(policyPath, JSON.stringify({schemaVersion: 1, cloud: grants})); }
  checkpoint();
  write(contract, 'Both dates are inclusive. Internal customer identifiers: private.');
  write(tests, 'Raw test fixture includes private rows.');
  return {root, write, checkpoint, request, grant, save, policy};
}

function completionResponse(message, finishReason) {
  return new Response(JSON.stringify({
    id: 'chatcmpl-fixture', object: 'chat.completion', created: 1780000000, model: 'review-model-2026',
    choices: [{index: 0, message: {role: 'assistant', refusal: null, ...message}, finish_reason: finishReason, logprobs: null}],
    usage: {prompt_tokens: 41, completion_tokens: 9, total_tokens: 50},
  }), {headers: {'Content-Type': 'application/json'}});
}

test('local task context points to scoped CSV files and the current checkpoint', async t => {
  const {root, request} = fixture(t);
  const input = {...request, maxInputBytes: 800,
    route: {mode: 'local', harness: 'omp', provider: 'local-runtime', model: 'local-coder'},
    sources: [{path: contract}, {path: tests}]};
  const {payload, receipt, preview} = JSON.parse(execFileSync(process.execPath, [contextScript, 'preview', '-'],
    {cwd: root, input: JSON.stringify(input), encoding: 'utf8'}));
  assert.ok(!existsSync(join(root, requestPath)));
  assert.deepEqual(payload.sources, [contract, tests]);
  assert.equal(payload.worktree, root);
  assert.deepEqual(payload.scope.checkpoint, proof(root, taskPath));
  assert.equal(payload.scope.candidate, 'a'.repeat(64));
  assert.equal(receipt.route.harness, 'oh-my-pi');
  assert.deepEqual(receipt.sources, [proof(root, contract), proof(root, tests)]);
  assert.doesNotMatch(JSON.stringify(payload), /customer identifiers|private rows/);
  await assert.rejects(sendContext(root, input, preview, () => assert.fail('local context must never be sent')),
    /cloud send requires/i);
});

test('cloud sends the reviewed CSV text only to the approved route and returns metadata', async t => {
  const {root, request, policy, save} = fixture(t);
  policy();
  save();
  const {preview, payload, receipt} = prepareContext(root, requestPath);
  assert.deepEqual(payload, {assignment: request.assignment, excerpts: request.sources.map(source => source.excerpt)});
  const fetcher = (url, init) => {
    assert.equal(url, endpoint);
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.authorization, 'Bearer fixture');
    const body = JSON.parse(init.body);
    assert.deepEqual(body, {model: request.route.model, messages: [{role: 'user', content: JSON.stringify(payload)}]});
    assert.doesNotMatch(init.body, /private|customer|docs\/export|tests\/export|candidate|928AB4095AD8/);
    return completionResponse({content: 'Add a leap-day case.'}, 'stop');
  };
  const result = await sendContext(root, requestPath, preview, fetcher, {OVERDRIVE_FIXTURE_KEY: 'fixture'});
  assert.deepEqual(result, {receipt: {...receipt, observedModel: 'review-model-2026', finishReason: 'stop'}, outcome: 'completed', response: 'Add a leap-day case.'});
  assert.doesNotMatch(JSON.stringify(result.receipt), /Add a leap-day case|Both dates are inclusive|Bearer/);
});

for (const {message, reason, outcome, response = null} of [
  {message: {content: 'Partial advisory'}, reason: 'length', outcome: 'truncated', response: 'Partial advisory'},
  {message: {content: null, refusal: 'Unable to help with this request.'}, reason: 'stop', outcome: 'refused'},
  {message: {content: 'Filtered fragment'}, reason: 'content_filter', outcome: 'filtered'},
  {message: {content: 'Unconfirmed text'}, reason: null, outcome: 'interrupted'},
  {message: {content: 'Unconfirmed text'}, outcome: 'interrupted'},
  {message: {content: 'Unrecognized termination'}, reason: 'unknown', outcome: 'unsupported'},
  {message: {content: ' '}, reason: 'stop', outcome: 'unsupported'},
  {message: {role: 'tool', tool_call_id: 'call_fixture', content: 'Tool output'}, reason: 'stop', outcome: 'unsupported'},
  {message: {content: 'Unconfirmed text', refusal: {reason: 'denied'}}, reason: 'stop', outcome: 'unsupported'},
  {
    message: {content: null, tool_calls: [{id: 'call_fixture', type: 'function', function: {name: 'example', arguments: '{}'}}]},
    reason: 'tool_calls', outcome: 'unsupported',
  },
]) {
  test('cloud classifies ' + outcome + ' output with finish reason ' + String(reason), async t => {
    const {root, request, policy} = fixture(t);
    policy();
    const {preview} = prepareContext(root, request);
    const result = await sendContext(root, request, preview,
      () => completionResponse(message, reason), {OVERDRIVE_FIXTURE_KEY: 'fixture'});
    assert.equal(result.outcome, outcome);
    assert.equal(result.receipt.finishReason, reason ?? null);
    assert.equal(result.response, response);
  });
}

test('cloud classifies an interrupted connection without an observed model or termination reason', async t => {
  const {root, request, policy} = fixture(t);
  policy();
  const {preview} = prepareContext(root, request);
  const result = await sendContext(root, request, preview,
    async () => { throw new TypeError('fetch failed'); }, {OVERDRIVE_FIXTURE_KEY: 'fixture'});
  assert.equal(result.outcome, 'interrupted');
  assert.equal(result.receipt.observedModel, null);
  assert.equal(result.receipt.finishReason, null);
  assert.equal(result.response, null);
});

test('cloud preparation rejects unapproved routes, source access, and input budgets', t => {
  const {root, request, grant, policy, save} = fixture(t);
  save();
  assert.throws(() => prepareContext(root, requestPath), /context-policy/);
  policy([{...grant, role: 'implementer'}]);
  assert.throws(() => prepareContext(root, requestPath), /cloud grant/i);
  policy([{...grant, sources: [contract]}]);
  assert.throws(() => prepareContext(root, requestPath), /outside this cloud grant/i);
  policy([{...grant, maxInputBytes: 10}]);
  assert.throws(() => prepareContext(root, requestPath), /input budget/i);
  policy();
  save({...request, route: {...request.route, endpoint: 'http://cloud.example/'}});
  assert.throws(() => prepareContext(root, requestPath), /HTTPS/);
  save({...request, sources: [{path: '../outside', excerpt: 'outside'}]});
  assert.throws(() => prepareContext(root, requestPath), /invalid repository-relative path/i);
  const linked = 'docs/linked.md';
  symlinkSync(join(root, contract), join(root, linked));
  policy([{...grant, sources: [linked]}]);
  save({...request, sources: [{path: linked, excerpt: 'linked data'}]});
  assert.throws(() => prepareContext(root, requestPath), /direct worktree file/i);
});

test('a changed excerpt, source, policy or checkpoint invalidates cloud approval before networking', async t => {
  const {root, request, grant, policy, save, checkpoint, write} = fixture(t);
  const denyFetch = () => assert.fail('changed context reached the transport');
  policy();
  save();
  let {preview} = prepareContext(root, requestPath);
  save({...request, assignment: 'Use one new task constraint.'});
  await assert.rejects(sendContext(root, requestPath, preview, denyFetch), /exact current preview/i);
  ({preview} = prepareContext(root, requestPath));
  write(contract, 'Revision to the source.');
  await assert.rejects(sendContext(root, requestPath, preview, denyFetch), /exact current preview/i);
  ({preview} = prepareContext(root, requestPath));
  policy([{...grant, maxInputBytes: 450}]);
  await assert.rejects(sendContext(root, requestPath, preview, denyFetch), /exact current preview/i);
  ({preview} = prepareContext(root, requestPath));
  checkpoint({candidate: 'b'.repeat(64)});
  await assert.rejects(sendContext(root, requestPath, preview, denyFetch), /exact current preview/i);
});

test('checkpoint status reports a verified metadata receipt and detects tampering', t => {
  const {root, policy, save, checkpoint, write} = fixture(t);
  policy();
  save();
  const {receipt} = prepareContext(root, requestPath);
  const path = '.overdrive/evidence/context/CSV-DATE-RANGE-3C5A3A3C131B.json';
  write(path, JSON.stringify({...receipt, observedModel: 'review-model-2026'}));
  checkpoint({contextDispatch: proof(root, path)});
  const status = () => JSON.parse(execFileSync(process.execPath, [rootScript, 'checkpoint', task], {cwd: root, encoding: 'utf8'}));
  assert.deepEqual(status().contextDispatch, {path, stage: 'review', role: 'reviewer', mode: 'cloud',
    provider: 'fixture-provider', model: 'review-model', observedModel: 'review-model-2026', sourceCount: 2});
  write(path, '{}');
  const result = status();
  assert.equal(result.contextDispatch.state, 'unverified');
  assert.ok(result.syncIssues.some(issue => issue.path === path));
});
