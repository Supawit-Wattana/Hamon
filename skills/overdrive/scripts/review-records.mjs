import { join } from 'node:path';
import { validateRoadmap } from '../../overdrive-review/scripts/build-roadmap.mjs';
import { isDeepStrictEqual } from 'node:util';
import { checkApprovals, planDocumentSections, proof, readRepoFile, repoJson, reviewedPlanDocument,
  reviewedPlanTerms, sha256 } from './evidence.mjs';
import { directories, directFile, writeReview } from './render-review.mjs';
import { readAcceptedRoadmaps, readRoadmapDraft, readWorkflowRecords, roadmapFolder, sameRoadmap,
  verifyRoadmapProgression } from './roadmap-state.mjs';
import { recordId, workflowFolder } from './task-checkpoint.mjs';
import { requirePlanReview, saveWorkflowCheckpoint } from './workflow.mjs';
import { refreshWorkspaceReview, saveWorkspaceSnapshot } from './workspace-review.mjs';
import { workspaceReviewPath } from './review-page.mjs';
import { revisionResult, withRevisionLock } from './review-revisions.mjs';
import { requireWritableWorkspace } from './workspace-layout.mjs';

function id(value, label) {
  if (typeof value !== 'string' || !recordId.test(value)) throw new Error('Supply a filename-safe ' + label);
  return value;
}

async function writeRoadmap(root, stream, round, input) {
  const data = repoJson(root, input);
  const version = id(data?.version, 'roadmap version');
  if (data.state !== 'proposed' || ['source', 'sourceProof', 'layers'].some(key => Object.hasOwn(data, key))) {
    throw new Error('Supply a proposed roadmap model without viewer metadata');
  }
  const base = `${roadmapFolder}/${id(stream, 'roadmap stream')}/${version}-${id(round, 'roadmap round')}`;
  const path = `${base}/roadmap.json`;
  const artifact = `${base}/index.html`;
  const bytes = JSON.stringify(data, null, 2) + '\n';
  const source = {path, sha256: sha256(bytes)};
  const model = validateRoadmap({...data, source: path, sourceProof: source});
  verifyRoadmapProgression(root, {group: stream, version, nodes: model.tasks, model, roadmap: {id: version, source}});
  const saved = await saveWorkspaceSnapshot(root, 'roadmap', model, join(root, artifact), {
    refresh: false,
    async prepare() {
      const accepted = await readAcceptedRoadmaps(root, await readWorkflowRecords(root), []);
      if ([...accepted.values()].some(item => item.group === stream && item.version === version &&
          (item.id !== artifact || item.roadmap.source.sha256 !== source.sha256))) {
        throw new Error('This roadmap version is already accepted. Propose an amendment with a new version.');
      }
      await directories(root, base, true);
      await directFile(join(root, path));
      await writeReview(join(root, path), bytes);
    },
  });
  const artifactProof = proof(root, saved.path);
  const savedSource = saved.reused ? readRoadmapDraft(root, artifactProof).roadmap.source : source;
  return {...revisionResult(saved.path, saved.reused), source: savedSource, artifact: artifactProof,
    href: `${workspaceReviewPath}#roadmap?revision=${encodeURIComponent(saved.path)}`};
}

function savedPlanResult(root, path, source, termsSha256, reused) {
  return {...revisionResult(path, reused), source, termsSha256, expected: proof(root, path).sha256,
    href: `${workspaceReviewPath}#plan?revision=${encodeURIComponent(path)}`};
}

function comparablePlan(root, record, body) {
  const {sha256, comparison} = reviewedPlanTerms(root, record, {compare: true});
  return {sha256, content: {body, terms: comparison, roadmap: record.roadmap.artifact, design: record.plan.design}};
}

function savedPlanContent(root, record) {
  try {
    return comparablePlan(root, record, reviewedPlanDocument(root, record.task, record.plan));
  } catch {
    // A stale or incomplete plan cannot serve as the current review artifact.
    return undefined;
  }
}

async function writePlan(root, input) {
  const {expected, document, record} = repoJson(root, input);
  if (expected !== null && (typeof expected !== 'string' || !/^[0-9a-f]{64}$/.test(expected))) {
    throw new Error('Supply the current workflow file SHA-256 or null');
  }
  if (record?.schemaVersion !== 5 || !record.plan || record.plan.source !== undefined || record.plan.approval !== undefined ||
      Object.keys(record).some(key => !['schemaVersion', 'task', 'roadmap', 'plan', 'inventory', 'quality', 'prerequisites'].includes(key))) {
    throw new Error('Supply a schema 5 draft workflow record without plan source, approval, or delivery evidence');
  }
  const task = id(record.task, 'task ID');
  const version = id(record.plan.id, 'plan version');
  const body = planDocumentSections(document);
  return withRevisionLock(root, 'plan/' + task, async () => {
    const records = await readWorkflowRecords(root);
    const accepted = (await readAcceptedRoadmaps(root, records)).get(record.roadmap?.artifact?.path);
    if (!accepted || !sameRoadmap(accepted.roadmap, record.roadmap) || !accepted.nodes.some(node => node.id === task)) {
      throw new Error('Use the recorded accepted roadmap for this task');
    }
    // Take the approval from the verified record, excluding unproved input metadata.
    record.roadmap = accepted.roadmap;
    const plans = [...records].filter(([, item]) => item?.task === task && typeof item.plan?.id === 'string')
      .sort(([a, left], [b, right]) => right.plan.id.localeCompare(left.plan.id, 'en', {numeric: true}) ||
        b.localeCompare(a));
    const sameVersion = plans.filter(([, item]) => item.plan.id === version);
    if (sameVersion.length > 1) throw new Error('Multiple workflow records claim this plan version');
    const initial = `${workflowFolder}/${task}.json`;
    const path = sameVersion[0]?.[0] ?? (await directFile(join(root, initial)) ? `${workflowFolder}/${task}-${version}.json` : initial);
    const output = join(root, path);
    const read = async () => await directFile(output) ? readRepoFile(root, path) : null;
    const original = await read();
    const previous = original && JSON.parse(original);
    if (previous) {
      if (previous.task !== task || previous.plan?.id !== version) throw new Error('Workflow path belongs to another task or plan');
      if (previous.plan.approval !== undefined) throw new Error('This plan version is already approved. Draft an amendment with a new version.');
    }
    if ((original ? sha256(original) : null) !== expected) throw new Error('Plan draft changed. Reload the workflow record before saving');
    const {sha256: termsSha256, content} = comparablePlan(root, record, body);
    const [latest, following] = previous ? [[path, previous]] : plans;
    if (latest && following?.[1].plan.id !== latest[1].plan.id) {
      const comparison = savedPlanContent(root, latest[1]);
      if (comparison && isDeepStrictEqual(comparison.content, content)) {
        return savedPlanResult(root, latest[0], latest[1].plan.source, comparison.sha256, true);
      }
    }
    const contents = JSON.stringify({task, plan: version, sections: document}, null, 2) + '\n';
    const digest = sha256(contents);
    const sourceDirectory = `.overdrive/evidence/plan-source/${task}/${version}`;
    const source = {path: `${sourceDirectory}/${digest}.json`, sha256: digest};
    await directories(root, sourceDirectory, true);
    await directFile(join(root, source.path));
    await writeReview(join(root, source.path), contents);
    record.plan.source = source;
    const current = await read();
    if ((current ? sha256(current) : null) !== expected) throw new Error('Plan draft changed during validation. Reload the workflow record');
    await writeReview(output, JSON.stringify(record, null, 2) + '\n', {replace: original !== null});
    return savedPlanResult(root, path, source, termsSha256, false);
  });
}

export async function recordPlanApproval(root, path, input) {
  await requireWritableWorkspace(root);
  if (!path.startsWith(`${workflowFolder}/`) || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/.test(path.slice(workflowFolder.length + 1))) {
    throw new Error('Choose a plan workflow file under ' + workflowFolder);
  }
  const task = id(repoJson(root, path).task, 'task ID');
  const {by, reference, sha256, roadmapSha256, termsSha256} = repoJson(root, input);
  const approval = {by, reference, sha256, roadmapSha256, termsSha256};
  const result = await withRevisionLock(root, 'plan/' + task, async () => {
    const original = readRepoFile(root, path);
    const record = JSON.parse(original);
    if (record.task !== task || record.schemaVersion !== 5 || !record.plan?.source?.path?.startsWith('.overdrive/evidence/plan-source/')) {
      throw new Error('Select the saved JSON plan draft before recording its approval');
    }
    if (record.plan.approval !== undefined && !isDeepStrictEqual(record.plan.approval, approval)) {
      throw new Error('This plan version is already approved. Draft an amendment with a new version.');
    }
    const replay = record.plan.approval !== undefined;
    record.plan.approval = approval;
    const approved = checkApprovals(root, record);
    if (!replay) {
      requirePlanReview(root, record, approved, path);
      if (!readRepoFile(root, path).equals(original)) throw new Error('Plan draft changed during approval');
      await writeReview(join(root, path), JSON.stringify(record, null, 2) + '\n', {replace: true});
    }
    return {path, approval, record: proof(root, path)};
  });
  return refreshSavedReview(root, result);
}

export async function updateReviewRecords(root, [command, ...args], usage) {
  if (!await directories(root, '.overdrive')) throw new Error('No existing .overdrive workspace. Run Overdrive init first.');
  await requireWritableWorkspace(root);
  let result;
  if (command === 'roadmap' && args.length === 3) result = await writeRoadmap(root, ...args);
  else if (command === 'plan' && args.length === 1) result = await writePlan(root, args[0]);
  else if (command === 'checkpoint' && args.length === 2) {
    const [task, input] = args;
    result = {checkpoint: await saveWorkflowCheckpoint(root, task, repoJson(root, input), {json: true})};
  } else throw new Error(usage);

  return refreshSavedReview(root, result);
}

async function refreshSavedReview(root, result) {
  let warnings = [];
  try {
    const review = await refreshWorkspaceReview(root, {onWarnings: messages => { warnings = messages; }});
    return {...result, review, warningCount: warnings.length, warnings: warnings.slice(0, 10)};
  } catch (error) {
    throw new Error('Records were saved. Run review refresh after resolving the viewer error: ' + error.message, {cause: error});
  }
}
