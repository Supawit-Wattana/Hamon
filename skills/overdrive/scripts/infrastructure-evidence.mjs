import {storageRelative, canonicalWorkspacePath, sameWorkspaceValue as isDeepStrictEqual, workspaceJoin} from './workspace-paths.mjs';
import {auditOperation} from './review-page.mjs';
import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {parseArgs} from 'node:util';
import { createInfrastructureReview } from '../assets/infrastructure-review.mjs';
import { repoJson, repoPath } from './evidence.mjs';
import { directories, directFile, entries, writeReview } from './render-review.mjs';
import { latestJsonRevision, noMaterialChanges, withRevisionLock } from './review-revisions.mjs';
import { workflowFolder } from './task-checkpoint.mjs';
import { readTerraformSource } from './terraform-source.mjs';
import { checkedCandidate } from './workflow.mjs';
import { requireWritableWorkspace } from './workspace-layout.mjs';

const {sourceLabels, readSources, makeSnapshot} = createInfrastructureReview();
const evidenceDirectory = '.hamon/evidence/infrastructure-review';
const scopeName = /^[a-z0-9][a-z0-9._-]{0,99}$/i;
const labels = new Set(['Unchanged', 'Create', 'Update in place', 'Destroy', 'Read', 'Remove from state',
  'Replace', 'Import', 'Move', 'Other action']);
const statuses = new Set(['Passed', 'Failed', 'Error', 'Unknown', 'Not recorded']);
const countKeys = ['create', 'update', 'delete', 'forget', 'read'];
const identifier = '[\\p{ID_Start}_][\\p{ID_Continue}-]*';
const addressPart = identifier + '(?:\\[(?:\\d+|\\*[1-9]\\d*)\\])?';
const resourceAddress = new RegExp('^' + addressPart + '(?:\\.' + addressPart + ')*(?: \\(deposed [1-9]\\d*\\))?$', 'u');
const outputIdentifier = new RegExp('^' + identifier + '$', 'u');
const digest = /^[a-f0-9]{64}$/;
const gitObject = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const planFlags = ['applyable', 'complete'];

function workflowPath(path) {
  const canonicalPath = canonicalWorkspacePath(repoPath(path));
  if (!canonicalPath.startsWith(workflowFolder + '/') ||
      !/^[^/]+\.json$/.test(canonicalPath.slice(workflowFolder.length + 1))) {
    throw new Error('Expected a workspace workflow receipt path.');
  }
  return path;
}

function normalizeDelivery({workflow, candidate, termsSha256, base, commit}) {
  if (!digest.test(candidate ?? '') || !digest.test(termsSha256 ?? '') ||
      (base !== null && !gitObject.test(base ?? '')) || (commit !== undefined && !gitObject.test(commit))) {
    throw new Error('Invalid infrastructure workflow evidence.');
  }
  return {workflow: workflowPath(workflow), candidate, termsSha256, base, ...(commit ? {commit} : {})};
}

function createAddressRedactor() {
  const aliases = new Map();
  const counts = new Map();
  return value => {
    if (typeof value !== 'string') return undefined;
    const result = value.replace(/\["(?:\\.|[^"\\])*"\]| \(deposed [^)]+\)$/g, (token, offset) => {
      const group = value.slice(0, offset);
      const key = group + token;
      if (!aliases.has(key)) {
        const next = (counts.get(group) || 0) + 1;
        counts.set(group, next);
        aliases.set(key, token.startsWith('[') ? `[*${next}]` : ` (deposed ${next})`);
      }
      return aliases.get(key);
    });
    return resourceAddress.test(result) ? result : undefined;
  };
}

function safeSourcePath(value) {
  if (typeof value !== 'string' || /[<>\x00-\x1f]/.test(value)) return undefined;
  const file = value.replace(/:\d+$/, '');
  if (file.includes(':')) return undefined;
  try { return repoPath(file) && value; } catch { return undefined; }
}

function safeAction(value) {
  return typeof value === 'string' && value.split(' → ').every(action => labels.has(action)) ? value : undefined;
}

function safeCount(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid infrastructure evidence count.');
  return value;
}

function safeCheckDetail(value) {
  return typeof value === 'string' && (/^[1-9]\d* reported problems?$/.test(value) ||
    value === 'Object-level status. No instance results were included.' ||
    value === 'Terraform could not determine the result at plan time.') ? value : '';
}

function normalizeEvidence(record, stack, revision, {redact = false} = {}) {
  const {schemaVersion, recordedAt, sources, stateCount, resources, plan, delivery} = record || {};
  if (schemaVersion !== 1 || record.stack !== stack || record.revision !== revision ||
    typeof recordedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(recordedAt) ||
    !Number.isFinite(Date.parse(recordedAt)) || !sources || !Array.isArray(resources) ||
    Boolean(sources.plan) !== Boolean(plan) || (plan && (!Array.isArray(plan.outputs) || !Array.isArray(plan.tests)))) {
    throw new Error('Invalid infrastructure review evidence.');
  }
  const sourceNames = Object.fromEntries(Object.keys(sourceLabels).flatMap(source => {
    const name = sources[source];
    return typeof name === 'string' && name.trim() && !/[\\/<>\x00-\x1f]/.test(name) ? [[source, name]] : [];
  }));
  if (!Object.keys(sourceNames).length || (plan && !sourceNames.plan)) throw new Error('Invalid infrastructure evidence sources.');
  const getAddress = redact ? createAddressRedactor() :
    value => typeof value === 'string' && resourceAddress.test(value) ? value : undefined;
  // Resolve resource identities before links so an archived address always names the same object within its revision.
  const addresses = resources.map(node => getAddress(node?.id));
  const seen = new Set();
  const nodes = resources.flatMap((node, index) => {
    const id = addresses[index];
    const inventory = node?.provenance?.inventory;
    if (!id || seen.has(id) || typeof inventory !== 'string' || !Object.hasOwn(sourceNames, inventory)) return [];
    seen.add(id);
    const planned = safeAction(node.planned);
    const path = node.provenance.pathSource === 'ast' && sourceNames.ast ? safeSourcePath(node.path) : undefined;
    const links = node.provenance.dependencySource;
    const dependencySource = typeof links === 'string' && Object.hasOwn(sourceNames, links) &&
      Array.isArray(node.dependencies) ? links : undefined;
    const provenance = {inventory, dependencySource, pathSource: path ? 'ast' : undefined};
    return [{id, planned, path, provenance,
      dependencies: dependencySource ? node.dependencies.map(getAddress).filter(Boolean) : undefined}];
  });
  return {
    schemaVersion, stack, revision, recordedAt,
    sources: sourceNames,
    stateCount: sourceNames.state ? safeCount(stateCount) : null,
    resources: nodes,
    ...(delivery === undefined ? {} : {delivery: normalizeDelivery(delivery)}),
    plan: plan ? {
      errored: plan.errored === true,
      ...Object.fromEntries(planFlags.filter(key => typeof plan[key] === 'boolean').map(key => [key, plan[key]])),
      counts: plan.counts === null ? null : Object.fromEntries(countKeys.map(key => [key, safeCount(plan.counts?.[key])])),
      outputs: plan.outputs.flatMap(entry => Array.isArray(entry) && typeof entry[0] === 'string' &&
        outputIdentifier.test(entry[0]) && safeAction(entry[1]) ? [[entry[0], entry[1]]] : []),
      tests: plan.tests.flatMap(item => {
        const name = getAddress(item?.name);
        return name && statuses.has(item.status) ? [{name, status: item.status, detail: safeCheckDetail(item.detail)}] : [];
      }),
    } : null,
  };
}

function snapshotView(record, path) {
  const resources = record.resources.map(node => ({...node, name: node.id,
    state: node.planned ?? (node.provenance.inventory === 'state' ? 'Recorded in state' : sourceLabels[node.provenance.inventory]),
    kind: ['Replace', 'Destroy', 'Remove from state'].includes(node.planned) ? 'destructive' : 'neutral', checks: [],
  }));
  return makeSnapshot({...record, resources}, {id: path, scope: record.stack, group: 'workspace:' + record.stack,
    version: record.revision, time: record.recordedAt, artifact: path, delivery: record.delivery});
}

export async function readInfrastructureEvidence(root, warnings) {
  const found = [];
  let folders;
  try {
    folders = await entries(await directories(root, evidenceDirectory));
  } catch {
    warnings.push('Unreadable infrastructure evidence directory: ' + evidenceDirectory);
    return found;
  }
  for (const folder of folders.filter(folder => folder.isDirectory() && scopeName.test(folder.name))) {
    const scope = evidenceDirectory + '/' + folder.name;
    try {
      const files = await entries(await directories(root, scope));
      for (const file of files.filter(file => file.name.endsWith('.json') && scopeName.test(file.name.slice(0, -5)))) {
        const path = storageRelative(root, scope + '/' + file.name);
        try {
          const filename = workspaceJoin(root, path);
          if (!await directFile(filename)) continue;
          const data = await readFile(filename, 'utf8');
          const record = normalizeEvidence(JSON.parse(data), folder.name, file.name.slice(0, -5));
          found.push(snapshotView(record, path));
        } catch {
          warnings.push('Unreadable infrastructure evidence: ' + path);
        }
      }
    } catch {
      warnings.push('Unreadable infrastructure evidence directory: ' + scope);
    }
  }
  return found.sort((a, b) => b.time.localeCompare(a.time) || b.id.localeCompare(a.id, 'en', {numeric: true}));
}

function infrastructureContent({revision, recordedAt, sources, ...content}) {
  return {...content, sources: Object.keys(sources).sort()};
}

async function recordInfrastructureEvidence(root, {stack, revision, workflow, commit, source, ...files}) {
  await requireWritableWorkspace(root);
  if (!scopeName.test(stack ?? '')) throw new Error('Specify a filename-safe --stack for the stack and environment.');
  if (!scopeName.test(revision ?? '')) throw new Error('Specify a filename-safe --revision.');
  if (commit && !workflow) throw new Error('Specify --workflow with --commit.');
  if (source !== undefined && files.ast !== undefined) throw new Error('Specify either --source or --ast.');
  let delivery;
  if (workflow !== undefined) {
    const approved = repoJson(root, workflowPath(workflow));
    const current = checkedCandidate(root, approved, commit ? 'commit' : 'worktree', commit, {workflow});
    delivery = {workflow, candidate: current.digest, termsSha256: approved.plan.approval.termsSha256,
      base: current.base, ...(current.commit ? {commit: current.commit} : {})};
  }
  const supplied = Object.entries(files).filter(([, file]) => file);
  if (!supplied.length && !source) throw new Error('Specify at least one source with --state, --plan, --ast, or --source.');
  const sources = Object.fromEntries(supplied.map(([type, file]) => [type, basename(file)]));
  const documents = Object.fromEntries(await Promise.all(supplied.map(async ([type, file]) => {
    try { return [type, JSON.parse(await readFile(file, 'utf8'))]; }
    catch { throw new Error(sourceLabels[type] + ' could not be read as JSON.'); }
  })));
  if (source) {
    const parsed = await readTerraformSource(root, source);
    sources.ast = parsed.name;
    documents.ast = parsed.document;
  }
  const projection = readSources(sources, documents);
  const recordedAt = new Date().toISOString();
  const record = normalizeEvidence({...projection, schemaVersion: 1, stack, revision, recordedAt, delivery},
    stack, revision, {redact: true});
  const folder = evidenceDirectory + '/' + stack;
  const path = workspaceJoin(root, folder, revision + '.json');
  const serialized = JSON.stringify(record, null, 2) + '\n';
  const result = await withRevisionLock(root, folder, async () => {
    if (!(await directories(root, folder) && await directFile(path))) {
      const latest = await latestJsonRevision(root, folder, scopeName, (data, version) => {
        const saved = normalizeEvidence(data, stack, version);
        return {time: saved.recordedAt, content: infrastructureContent(saved)};
      });
      if (latest && isDeepStrictEqual(latest.content, infrastructureContent(record))) {
        return noMaterialChanges + ' ' + workspaceJoin(root, latest.path);
      }
    }
    await directories(root, folder, true);
    const status = await writeReview(path, serialized, {equivalent: existing => {
      try {
        const parsed = JSON.parse(existing);
        return JSON.stringify({...parsed, recordedAt}, null, 2) + '\n' === serialized;
      } catch { return false; }
    }});
    return status + ' ' + path;
  });
  console.log(result);
  const {refreshWorkspaceReview} = await import('./workspace-review.mjs');
  const audit = await auditOperation('Automatic Review audit refresh', () => refreshWorkspaceReview(root));
  if (audit.value) console.log('Workspace review: ' + audit.value);
  for (const warning of audit.auditWarnings ?? []) console.warn('Audit warning: ' + warning);
}

async function main() {
  const {values} = parseArgs({options: Object.fromEntries(['stack', 'revision', 'workflow', 'commit', 'source', ...Object.keys(sourceLabels)]
    .map(key => [key, {type: 'string'}]))});
  await recordInfrastructureEvidence(realpathSync(process.cwd()), values);
}

if (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
