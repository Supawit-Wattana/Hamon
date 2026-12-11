import {canonicalWorkspacePath} from './workspace-paths.mjs';
import { randomUUID } from 'node:crypto';
import {parseArgs} from 'node:util';
import { embeddedSnapshot, readRepoFile, sha256 } from './evidence.mjs';
import { evidenceEntries } from './render-review.mjs';
import { readWorkflowRecords, roadmapFolder } from './roadmap-state.mjs';
import { recordId } from './task-checkpoint.mjs';

const usage = `Usage: generate-id.mjs task|scoped PREFIX [--key KEY] [--used ID ...]
       generate-id.mjs roadmap STREAM PREFIX [--key KEY] [--used ID ...]
       generate-id.mjs plan TASK PREFIX [--key KEY] [--used ID ...]`;

const folded = value => typeof value === 'string' ? value.toLowerCase() : undefined;

function optionalFile(root, path) {
  try { return readRepoFile(root, path); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function roadmapIds(root, stream) {
  const ids = [];
  const groups = await evidenceEntries(root, roadmapFolder);
  for (const group of groups) {
    if (!group.isDirectory() || (stream && group.name.toLowerCase() !== stream)) continue;
    const folder = `${roadmapFolder}/${group.name}`;
    for (const entry of await evidenceEntries(root, folder)) {
      if (stream) ids.push(entry.name.match(/^(.+)-approval\.json$/i)?.[1]);
      if (!entry.isDirectory()) continue;
      const path = `${folder}/${entry.name}`;
      const source = optionalFile(root, `${path}/roadmap.json`);
      const snapshot = source ? undefined : optionalFile(root, `${path}/index.html`);
      const model = source ? JSON.parse(source) : snapshot ? embeddedSnapshot(snapshot, 'roadmap-data') : undefined;
      if (!model) continue;
      if (stream) ids.push(model.version);
      else for (const task of model.tasks ?? []) ids.push(task?.id);
    }
  }
  return ids;
}

async function savedIds(root, kind, scope) {
  if (kind === 'scoped') return [];
  const records = [...(await readWorkflowRecords(root)).values()];
  if (kind === 'task') {
    const [checkpoints, cards] = await Promise.all([
      evidenceEntries(root, '.hamon/delivery/tasks'), roadmapIds(root),
    ]);
    return [...checkpoints.map(entry => entry.name.match(/^(.+)\.(?:json|md)$/i)?.[1]),
      ...cards, ...records.map(record => record?.task)];
  }
  if (kind === 'roadmap') {
    const prefix = `${roadmapFolder}/${scope}/`;
    const history = records.filter(record => folded(canonicalWorkspacePath(record?.roadmap?.artifact?.path))?.startsWith(prefix));
    return [...await roadmapIds(root, scope), ...history.map(record => record.roadmap.id)];
  }
  const sources = '.hamon/delivery/plans';
  const taskDirectories = (await evidenceEntries(root, sources)).filter(entry =>
    entry.isDirectory() && entry.name.toLowerCase() === scope);
  const versions = await Promise.all(taskDirectories.map(entry => evidenceEntries(root, `${sources}/${entry.name}`)));
  return [...versions.flat().map(entry => entry.name),
    ...records.filter(record => folded(record?.task) === scope).map(record => record.plan?.id)];
}

async function main(args) {
  const {values, positionals} = parseArgs({args, allowPositionals: true, options: {
    help: {type: 'boolean'}, key: {type: 'string'}, used: {type: 'string', multiple: true},
  }});
  if (values.help) return usage;
  const [kind, ...parts] = positionals;
  if (!['task', 'scoped', 'roadmap', 'plan'].includes(kind)) throw new Error(usage);
  const savedScope = kind === 'roadmap' || kind === 'plan';
  if (parts.length !== (savedScope ? 2 : 1)) throw new Error(usage);

  const prefix = savedScope ? parts[1] : parts[0].replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toUpperCase();
  if (savedScope && (!recordId.test(prefix) || !recordId.test(parts[0]))) {
    throw new Error('Supply a filename-safe prefix and an exact filename-safe stream or task ID');
  }
  if (!prefix) throw new Error('Supply an ID prefix with ASCII letters or digits. Use a short romanized phrase if needed.');
  if (values.key !== undefined && !values.key.trim()) throw new Error('Supply a non-empty creation key');

  const ids = await savedIds(process.cwd(), kind, savedScope ? parts[0].toLowerCase() : undefined);
  const occupied = new Set([...ids, ...(values.used ?? [])].map(folded));
  const key = values.key ?? randomUUID();
  for (let attempt = 0; ; attempt++) {
    const uniqueKey = attempt === 0 ? key : `${key}\0${attempt}`;
    const candidate = `${prefix}-${sha256(uniqueKey).slice(0, 12).toUpperCase()}`;
    if (!occupied.has(candidate.toLowerCase())) return candidate;
  }
}

main(process.argv.slice(2)).then(console.log).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
