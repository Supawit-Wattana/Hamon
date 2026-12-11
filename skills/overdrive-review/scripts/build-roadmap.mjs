import {decisionTriage} from '../../overdrive/scripts/decision-triage.mjs';
import {validateMilestoneRoadmap} from '../../overdrive/scripts/milestone-model.mjs';
import { readFile } from 'node:fs/promises';
import { existsSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkRoadmapProjection, designReviewers, qualitySchedule, roadmapSourceModel } from '../../overdrive/scripts/evidence.mjs';
import { renderReview } from '../../overdrive/scripts/render-review.mjs';
import { saveWorkspaceSnapshot, validRoadmapDate } from '../../overdrive/scripts/workspace-review.mjs';

function object(value, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(path + ' must be an object');
  }
}

function textFields(record, path, fields) {
  object(record, path);
  for (const key of fields) {
    if (typeof record[key] !== 'string' || !record[key].trim()) {
      throw new Error(path + '.' + key + ' must be nonempty text');
    }
  }
}

function array(value, path, minimum = 0) {
  if (!Array.isArray(value) || value.length < minimum) {
    throw new Error(path + ' must be an array' + (minimum ? ' with at least one entry' : ''));
  }
  return value;
}

function allowed(value, path, choices) {
  if (!choices.includes(value)) throw new Error(path + ' must be one of ' + choices.join(', '));
}

function taskReferences(value, path, tasks) {
  const seen = new Set();
  for (const id of array(value, path)) {
    if (!tasks.has(id)) throw new Error(path + ' refers to unknown task ' + id);
    if (seen.has(id)) throw new Error(path + ' repeats task ' + id);
    seen.add(id);
  }
}

function dependencyLayers(tasks) {
  const successors = new Map([...tasks.keys()].map(id => [id, []]));
  const unmet = new Map();
  const rank = new Map([...tasks.keys()].map(id => [id, 0]));
  for (const task of tasks.values()) {
    taskReferences(task.dependencies, 'Task ' + task.id + ' dependencies', tasks);
    unmet.set(task.id, task.dependencies.length);
    for (const id of task.dependencies) successors.get(id).push(task.id);
  }
  const ready = [...tasks.keys()].filter(id => !unmet.get(id));
  for (let index = 0; index < ready.length; index += 1) {
    const id = ready[index];
    for (const next of successors.get(id)) {
      rank.set(next, Math.max(rank.get(next), rank.get(id) + 1));
      unmet.set(next, unmet.get(next) - 1);
      if (!unmet.get(next)) ready.push(next);
    }
  }
  if (ready.length !== tasks.size) {
    const unresolved = [...tasks.keys()].filter(id => unmet.get(id));
    throw new Error('Dependency cycle prevents ordering: ' + unresolved.join(', '));
  }
  const layers = [];
  for (const [id, index] of rank) {
    layers[index] ??= [];
    layers[index].push(id);
  }
  return layers;
}

export function validateRoadmap(roadmap) {
  if(roadmap.kind==='milestone-roadmap')return validateMilestoneRoadmap(roadmap);
  textFields(roadmap, 'Roadmap', ['title', 'summary', 'version', 'source']);
  if (roadmap.revisionDate !== undefined && !validRoadmapDate(roadmap.revisionDate)) {
    throw new Error('Roadmap.revisionDate must be an ISO date or UTC timestamp');
  }
  if (roadmap.mermaid !== undefined) textFields(roadmap, 'Roadmap', ['mermaid']);
  if (roadmap.sourceProof !== undefined) {
    object(roadmap.scope, 'Roadmap.scope');
    for (const key of ['in', 'out']) {
      for (const item of array(roadmap.scope[key], 'Roadmap.scope.' + key, key === 'in' ? 1 : 0)) {
        if (typeof item !== 'string' || !item.trim()) throw new Error('Roadmap scope entries must be nonempty text');
      }
    }
  }
  allowed(roadmap.state, 'Roadmap.state', ['proposed', 'accepted']);
  if (roadmap.paperOnly !== undefined && typeof roadmap.paperOnly !== 'boolean') {
    throw new Error('Roadmap.paperOnly must be a boolean');
  }
  textFields(roadmap.git, 'Roadmap.git', ['endpoint']);
  allowed(roadmap.git.state, 'Roadmap.git.state', ['proposed', 'agreed']);

  const decisions = array(roadmap.decisions, 'Roadmap.decisions');
  const entries = array(roadmap.tasks, 'Roadmap.tasks');
  if (!entries.length && (roadmap.state !== 'proposed' || !decisions.length)) {
    throw new Error('A roadmap needs at least one task or a proposal with an open decision.');
  }
  const tasks = new Map();
  for (const [index, task] of entries.entries()) {
    const path = 'Roadmap.tasks[' + index + ']';
    textFields(task, path, ['id', 'title', 'summary', 'owner', 'priority']);
    allowed(task.status, path + '.status', ['proposed', 'ready', 'blocked', 'in-progress', 'done']);
    if (tasks.has(task.id)) throw new Error('Duplicate task ID: ' + task.id);
    const criteriaPending = task.status === 'blocked' || task.status === 'proposed';
    for (const criterion of array(task.acceptance, path + '.acceptance', criteriaPending ? 0 : 1)) {
      if (typeof criterion !== 'string' || !criterion.trim()) {
        throw new Error(path + '.acceptance entries must be nonempty text');
      }
    }
    tasks.set(task.id, task);
  }

  object(roadmap.gates, 'Roadmap.gates');
  for (const gate of ['approve', 'quality']) {
    const path = 'Roadmap.gates.' + gate;
    for (const [index, rule] of array(roadmap.gates[gate], path, 1).entries()) {
      textFields(rule, path + '[' + index + ']', ['title', 'applies', 'pass', 'evidence', 'decider', 'onFail']);
    }
  }
  qualitySchedule(roadmap);
  designReviewers(roadmap);

  for (const [index, decision] of decisions.entries()) {
    const path = 'Roadmap.decisions[' + index + ']';
    textFields(decision, path, ['title', 'question', 'owner']);
    decisionTriage(decision, {legacyBlocking:Boolean(decision.tasks?.length)});
    if (decision.recommendation !== undefined) textFields(decision, path, ['recommendation']);
    taskReferences(decision.tasks, path + '.tasks', tasks);
  }

  return {...roadmap, layers: dependencyLayers(tasks)};
}

async function main(args) {
  if (args.length !== 2) throw new Error('Usage: node build-roadmap.mjs <roadmap.json> <output.html>');
  const [input, output] = args.map(path => resolve(path));
  const data = JSON.parse(await readFile(input, 'utf8'));
  const canonical = data?.sourceProof && roadmapSourceModel(process.cwd(), data.sourceProof);
  if (canonical && Object.keys(data).length > 1) checkRoadmapProjection(data, canonical);
  const roadmap = validateRoadmap(canonical ? {...canonical, source: data.sourceProof.path, sourceProof: data.sourceProof} : data);
  const template = new URL('../assets/roadmap.html', import.meta.url);
  const saved = await saveWorkspaceSnapshot(process.cwd(), 'roadmap', roadmap, output, {canonical: Boolean(canonical)});
  const status = saved?.status ?? await renderReview(template, '<!-- ROADMAP_DATA -->', roadmap, output);
  console.log(status + ' ' + roadmap.tasks.length + ' roadmap tasks at ' + (saved ? resolve(saved.path) : output));
}

if (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
