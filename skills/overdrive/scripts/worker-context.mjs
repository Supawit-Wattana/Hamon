import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assertText, gitBase, proof, readRepoFile, repoJson, repoPath, sha256 } from './evidence.mjs';
import { resolveWorkerScope,loadWorkerRequest } from './worker-scope.mjs';
import { harnessName } from './wizard-scope.mjs';

const policyPath = '.hamon/config/context-policy.json';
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

// These terms enter the reviewed preview and its byte budget. The retained
// result digest identifies an independent review target without exporting its path.
export function delegationTerms(request) {
  return {
    role: request.role, domain: request.domain, action: request.action,
    lenses: request.lenses ?? [], stop: request.stop,
    ...(request.independentOf && {independentOf: {sha256: request.independentOf.sha256, context: 'fresh'}}),
  };
}

export function prepareContext(root, input) {
  const path = typeof input === 'string' ? input : null;
  const request = path === null ? input : repoJson(root, path);
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw new Error('Expected a context request object');
  const route = readRoute(request.route);
  const role = text(request.role, 'worker role');
  const scope = resolveWorkerScope(root, request);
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
  const payload = cloud ? {assignment, excerpts, ...(request.id && request.domain && request.action && {terms: delegationTerms(request)})} : {scope, worktree: root, assignment,
    sources: sources.map(source => source.path)};
  const inputBytes = Buffer.byteLength(asJson(payload));
  if (inputBytes > Math.min(limit, cloud?.max ?? limit)) throw new Error('Task context exceeds the approved input budget');
  const receipt = {schemaVersion: 1, scope, role, route, sources, inputBytes, contextSha256: sha256(asJson(payload)),
    ...(cloud && {policySha256: cloud.policySha256})};
  // Requirements discovery can precede Git initialization. Its exact revision
  // and sources already bind the preview; delivery keeps the Git-base binding.
  const preview = sha256(asJson([root, scope.kind === 'requirements' ? null : gitBase(root), receipt, path, limit]));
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
  function delivery(outcome, response, observedModel = null, finishReason = null) {
    return {receipt: {...receipt, observedModel, finishReason}, outcome, response};
  }

  let response;
  try {
    response = await fetcher(endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(60_000),
      headers: {'content-type': 'application/json', ...(key && {authorization: 'Bearer ' + key})},
      body: asJson({model, messages: [{role: 'user', content: asJson(payload)}]}),
    });
  } catch {
    return delivery('interrupted', null);
  }
  if (!response.ok) throw new Error('Cloud provider returned HTTP ' + response.status);

  let result;
  try {
    result = await response.json();
  } catch (error) {
    return delivery(error instanceof SyntaxError ? 'unsupported' : 'interrupted', null);
  }
  const choice = result?.choices?.[0];
  const message = choice?.message;
  const reason = choice?.finish_reason;
  const finishReason = typeof reason === 'string' ? reason : null;
  const observedModel = typeof result?.model === 'string' && result.model.trim() ? result.model : null;
  const content = typeof message?.content === 'string' && message.content.trim() ? message.content : null;

  let outcome = 'unsupported';
  const hasToolOutput = message?.function_call != null ||
    (message?.tool_calls != null && (!Array.isArray(message.tool_calls) || message.tool_calls.length > 0));
  if (finishReason === 'content_filter') outcome = 'filtered';
  else if (choice && reason == null) outcome = 'interrupted';
  else if (message?.role !== 'assistant' || hasToolOutput) outcome = 'unsupported';
  else if (message.refusal != null) {
    outcome = typeof message.refusal === 'string' && message.refusal.trim() ? 'refused' : 'unsupported';
  } else if (finishReason === 'length') outcome = 'truncated';
  else if (finishReason === 'stop' && content !== null) outcome = 'completed';

  return delivery(outcome, ['completed', 'truncated'].includes(outcome) ? content : null, observedModel, finishReason);
}

async function main([command, path, confirmed, ...extra]) {
  if (!path || extra.length || (command === 'preview' && confirmed !== undefined) ||
      (command === 'send' && confirmed === undefined) || !['preview', 'send'].includes(command)) {
    throw new Error('Usage: worker-context.mjs preview REQUEST | send REQUEST PREVIEW');
  }
  const {root,input} = loadWorkerRequest(path);
  const request = path === '-' ? input : path;
  if (command === 'send') return sendContext(root, request, confirmed);
  const {payload, receipt, preview} = prepareContext(root, request);
  return {payload, receipt, preview};
}

if (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  main(process.argv.slice(2)).then(result => console.log(JSON.stringify(result, null, 2))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
