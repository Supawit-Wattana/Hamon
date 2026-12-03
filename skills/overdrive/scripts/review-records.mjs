import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { validateRoadmap } from '../subskills/overdrive-review/scripts/build-roadmap.mjs';
import { isDeepStrictEqual } from 'node:util';
import { checkApprovals, planDocumentSections, proof, readRepoFile, repoJson, reviewedPlanTerms, sha256 } from './evidence.mjs';
import { directories, directFile, writeReview } from './render-review.mjs';
import { readAcceptedRoadmaps, readWorkflowRecords, roadmapFolder, sameRoadmap, verifyRoadmapProgression } from './roadmap-state.mjs';
import { recordId, workflowFolder } from './task-checkpoint.mjs';
import { requirePlanReview, saveWorkflowCheckpoint } from './workflow.mjs';
import { refreshWorkspaceReview, saveWorkspaceSnapshot } from './workspace-review.mjs';
import { workspaceReviewPath } from './review-page.mjs';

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
  const accepted = await readAcceptedRoadmaps(root, await readWorkflowRecords(root));
  if ([...accepted.values()].some(item => item.group === stream && item.version === version &&
      (item.id !== artifact || item.roadmap.source.sha256 !== source.sha256))) {
    throw new Error('This roadmap version is already accepted. Propose an amendment with a new version.');
  }
  await directories(root, base, true);
  await directFile(join(root, path));
  await writeReview(join(root, path), bytes);
  await saveWorkspaceSnapshot(root, 'roadmap', model, join(root, artifact), {refresh: false});
  return {source, artifact: proof(root, artifact), href: `${workspaceReviewPath}#roadmap?revision=${encodeURIComponent(artifact)}`};
}

async function withPlanLock(root, task, action) {
  const scratch = await directories(root, '.overdrive/scratch', true);
  const lock = join(scratch, `.${task.toLowerCase()}.plan-lock`);
  try { await mkdir(lock); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error('Another plan update is in progress for ' + task);
  }
  try { return await action(); }
  finally { await rm(lock, {recursive: true}); }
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
  planDocumentSections(document);
  return withPlanLock(root, task, async () => {
    const records = await readWorkflowRecords(root);
    const accepted = (await readAcceptedRoadmaps(root, records)).get(record.roadmap?.artifact?.path);
    if (!accepted || !sameRoadmap(accepted.roadmap, record.roadmap) || !accepted.nodes.some(node => node.id === task)) {
      throw new Error('Use the recorded accepted roadmap for this task');
    }
    // Take the approval from the verified record, excluding unproved input metadata.
    record.roadmap = accepted.roadmap;
    const sameVersion = [...records].filter(([, item]) => item.task === task && item.plan?.id === version);
    if (sameVersion.length > 1) throw new Error('Multiple workflow records claim this plan version');
    const initial = `${workflowFolder}/${task}.json`;
    const path = sameVersion[0]?.[0] ?? (await directFile(join(root, initial)) ? `${workflowFolder}/${task}-${version}.json` : initial);
    const output = join(root, path);
    const read = async () => await directFile(output) ? readRepoFile(root, path) : null;
    const original = await read();
    if (original) {
      const previous = JSON.parse(original);
      if (previous.task !== task || previous.plan?.id !== version) throw new Error('Workflow path belongs to another task or plan');
      if (previous.plan.approval !== undefined) throw new Error('This plan version is already approved. Draft an amendment with a new version.');
    }
    if ((original ? sha256(original) : null) !== expected) throw new Error('Plan draft changed. Reload the workflow record before saving');
    const {sha256: termsSha256} = reviewedPlanTerms(root, record);
    const contents = JSON.stringify({task, plan: version, sections: document}, null, 2) + '\n';
    const digest = sha256(contents);
    const sourceDirectory = `.overdrive/evidence/plan-source/${task}/${version}`;
    const source = {path: `${sourceDirectory}/${digest}.json`, sha256: digest};
    await directories(root, sourceDirectory, true);
    await directFile(join(root, source.path));
    await writeReview(join(root, source.path), contents);
    record.plan.source = source;
    const latest = await read();
    if ((latest ? sha256(latest) : null) !== expected) throw new Error('Plan draft changed during validation. Reload the workflow record');
    await writeReview(output, JSON.stringify(record, null, 2) + '\n', {replace: original !== null});
    return {path, source, termsSha256, expected: proof(root, path).sha256,
      href: `${workspaceReviewPath}#plan?revision=${encodeURIComponent(path)}`};
  });
}

export async function recordPlanApproval(root, path, input) {
  if (!path.startsWith(`${workflowFolder}/`) || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/.test(path.slice(workflowFolder.length + 1))) {
    throw new Error('Choose a plan workflow file under ' + workflowFolder);
  }
  const task = id(repoJson(root, path).task, 'task ID');
  const {by, reference, sha256, roadmapSha256, termsSha256} = repoJson(root, input);
  const approval = {by, reference, sha256, roadmapSha256, termsSha256};
  const result = await withPlanLock(root, task, async () => {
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
