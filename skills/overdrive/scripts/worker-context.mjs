import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assertText, gitBase, proof, readRepoFile, repoJson, repoPath, sha256, worktree } from './evidence.mjs';
import { currentTaskCheckpoint } from './task-checkpoint.mjs';
import { harnessName } from './wizard-scope.mjs';

const policyPath = '.overdrive/context-policy.json';
const text = (value, label) => assertText(value, label).trim();
const asJson = value => JSON.stringify(value);

function budget(value, label) {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error('Invalid ' + label);
  return value;
}

function cloudEndpoint(value) {
  const endpoint = new URL(text(value, 'cloud endpoint'));
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('Use an HTTPS cloud endpoint without credentials, a query, or a fragment');
  }
  return endpoint.href;
}

function readRoute(input) {
  if (!['local', 'cloud'].includes(input?.mode)) throw new Error('Choose an observed local or approved cloud route');
  return {
    mode: input.mode,
    harness: harnessName(input.harness),
    profile: text(input.profile ?? 'default', 'profile'),
    provider: text(input.provider, 'model provider'),
    model: text(input.model, 'model'),
    ...(input.mode === 'cloud' && {endpoint: cloudEndpoint(input.endpoint)}),
  };
}

function grants(root, route, role) {
  const bytes = readRepoFile(root, policyPath);
  const policy = JSON.parse(bytes);
  if (policy?.schemaVersion !== 1 || !Array.isArray(policy.cloud)) throw new Error('Invalid cloud context policy');
  const selected = policy.cloud.filter(grant => grant?.role === role && grant.provider === route.provider &&
    grant.model === route.model && cloudEndpoint(grant.endpoint) === route.endpoint);
  if (selected.length !== 1) throw new Error('Expected one workspace-approved cloud grant for this role and route');
  const [grant] = selected;
  if (!Array.isArray(grant.sources) || (grant.keyEnv !== undefined && !/^[A-Z][A-Z0-9_]*$/.test(grant.keyEnv))) {
    throw new Error('Invalid cloud grant sources or credential environment variable');
  }
  return {allowed: new Set(grant.sources.map(repoPath)), max: budget(grant.maxInputBytes, 'cloud input budget'),
    keyEnv: grant.keyEnv, policySha256: sha256(bytes)};
}

function contextScope(root, task, stage) {
  if (task == null && stage === 'groom') return {task: null, stage};
  if (typeof task !== 'string' || !task) throw new Error('Supply a task ID or use groom for an unsaved request');
  const checkpoint = currentTaskCheckpoint(root, task);
  if (!checkpoint?.stage || checkpoint.stage !== stage) {
    throw new Error('The requested stage must match the saved task checkpoint');
  }
  const {status, roadmap, workflow, candidate} = checkpoint;
  return {task, stage, status, roadmap, workflow, candidate, checkpoint: proof(root, checkpoint.path)};
}

export function prepareContext(root, input) {
  const path = typeof input === 'string' ? input : null;
  const request = path === null ? input : repoJson(root, path);
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw new Error('Expected a context request object');
  const route = readRoute(request.route);
  const role = text(request.role, 'worker role');
  const scope = contextScope(root, request.task, request.stage);
  const assignment = text(request.assignment, 'worker assignment');
  const limit = budget(request.maxInputBytes, 'requested input budget');
  if (!Array.isArray(request.sources)) throw new Error('List the exact context sources');

  const cloud = route.mode === 'cloud' ? grants(root, route, role) : null;
  const sources = [];
  const excerpts = [];
  const seen = new Set();
  for (const input of request.sources) {
    const path = repoPath(input?.path);
    if (seen.has(path)) throw new Error('Duplicate context source: ' + path);
    seen.add(path);
    if (cloud && !cloud.allowed.has(path)) throw new Error('Source is outside this cloud grant: ' + path);
    sources.push(proof(root, path));
    if (cloud) excerpts.push(text(input.excerpt, 'reviewed excerpt for ' + path));
  }
  // Cloud receives only the reviewed text. Source paths and worktree proofs remain local.
  const payload = cloud ? {assignment, excerpts} : {scope, worktree: root, assignment,
    sources: sources.map(source => source.path)};
  const inputBytes = Buffer.byteLength(asJson(payload));
  if (inputBytes > Math.min(limit, cloud?.max ?? limit)) throw new Error('Task context exceeds the approved input budget');
  const receipt = {schemaVersion: 1, scope, role, route, sources, inputBytes, contextSha256: sha256(asJson(payload)),
    ...(cloud && {policySha256: cloud.policySha256})};
  const preview = sha256(asJson([root, gitBase(root), receipt, path, limit]));
  return {payload, receipt, preview, keyEnv: cloud?.keyEnv};
}

export async function sendContext(root, input, confirmed, fetcher = fetch, env = process.env) {
  const {payload, receipt, preview, keyEnv} = prepareContext(root, input);
  if (receipt.route.mode !== 'cloud' || !confirmed || confirmed !== preview) {
    throw new Error('Cloud send requires approval of the exact current preview');
  }
  const key = keyEnv && env[keyEnv];
  if (keyEnv && !key) throw new Error('Cloud credential is unavailable in the approved environment variable');
  const {endpoint, model} = receipt.route;
  const response = await fetcher(endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(60_000),
    headers: {'content-type': 'application/json', ...(key && {authorization: 'Bearer ' + key})},
    body: asJson({model, messages: [{role: 'user', content: asJson(payload)}]}),
  });
  if (!response.ok) throw new Error('Cloud provider returned HTTP ' + response.status);
  const result = await response.json();
  const message = result?.choices?.[0]?.message;
  if (message?.tool_calls?.length || typeof message?.content !== 'string') {
    throw new Error('Cloud provider returned an unsupported response');
  }
  const observedModel = typeof result.model === 'string' && result.model.trim() ? result.model : null;
  return {receipt: {...receipt, observedModel}, response: message.content};
}

async function main([command, path, confirmed, ...extra]) {
  if (!path || extra.length || (command === 'preview' && confirmed !== undefined) ||
      (command === 'send' && confirmed === undefined) || !['preview', 'send'].includes(command)) {
    throw new Error('Usage: worker-context.mjs preview REQUEST | send REQUEST PREVIEW');
  }
  const root = worktree();
  const input = path === '-' ? JSON.parse(readFileSync(0, 'utf8')) : path;
  if (command === 'send') return sendContext(root, input, confirmed);
  const {payload, receipt, preview} = prepareContext(root, input);
  return {payload, receipt, preview};
}

if (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  main(process.argv.slice(2)).then(result => console.log(JSON.stringify(result, null, 2))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
