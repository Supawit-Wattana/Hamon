import {canonicalWorkspacePath, sameWorkspaceValue as isDeepStrictEqual} from './workspace-paths.mjs';
import {decisionTriage,blockingDecisionForTask} from './decision-triage.mjs';
import {milestoneRuleView} from './milestone-model.mjs';
import {verifyRoadmapRequirements, verifyTaskRequirements} from './requirements-intake.mjs';
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readlinkSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

import { roadmapTestTargets, testEvidenceTerms } from './test-evidence-contract.mjs';

import {assertText, repoPath, directPath, readRepoFile, repoJson, proof, sourceDigest, verifyProof, sha256, reviewJson} from './repo-evidence.mjs';
export {assertText, repoPath, directPath, readRepoFile, repoJson, proof, sourceDigest, verifyProof, sha256, reviewJson} from './repo-evidence.mjs';
export const GIT_INVENTORY_FORMAT = 'git-blob-v2';
const digestPattern = /^[0-9a-f]{64}$/;
const gitObject = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

export function roadmapSourceModel(root, source) {
  const markdown = verifyProof(root, source).toString('utf8');
  if (/^\.hamon\/delivery\/roadmaps\/[^/]+\/[^/]+\/roadmap\.json$/.test(canonicalWorkspacePath(source.path))) {
    wholeFileProof(source, 'JSON roadmap source');
    return canonicalRoadmap(JSON.parse(markdown));
  }
  const starts = [...markdown.matchAll(/^```overdrive-roadmap[ \t]*\r?$/gm)];
  if (!starts.length) return undefined;
  const block = markdown.match(/^```overdrive-roadmap[ \t]*\r?\n([^]*?)^```[ \t]*\r?$/m);
  if (starts.length !== 1 || !block) throw new Error('Expected one complete canonical roadmap block');
  return canonicalRoadmap(JSON.parse(block[1]));
}

function canonicalRoadmap(model) {
  if (!model || typeof model !== 'object' || Array.isArray(model) ||
      ['source', 'sourceProof', 'layers'].some(key => Object.hasOwn(model, key))) {
    throw new Error('Expected a canonical roadmap object without viewer metadata');
  }
  return model;
}

export function planDocumentSections(sections) {
  if (!Array.isArray(sections) || !sections.length || sections.some(section =>
    typeof section?.heading !== 'string' || !section.heading.trim() || /[\r\n]/.test(section.heading) ||
    typeof section.body !== 'string' || !section.body.trim())) {
    throw new Error('A JSON plan document needs sections with single-line headings and text bodies');
  }
  return sections.map(({heading, body}) => `## ${heading.trim()}\n\n${body.trim()}`).join('\n\n') + '\n';
}

function isJsonPlanSource(source) {
  return canonicalWorkspacePath(source?.path)?.startsWith('.hamon/delivery/plans/');
}

export function reviewedPlanDocument(root, task, plan) {
  const {source} = plan;
  const path = canonicalWorkspacePath(source?.path);
  if (path?.toLowerCase().startsWith('.hamon/delivery/tasks/') && path !== '.hamon/delivery/tasks/' + task + '.md') {
    throw new Error('The plan source belongs to another task');
  }
  const body = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(verifyProof(root, source));
  if (!isJsonPlanSource(source)) return body;
  wholeFileProof(source, 'JSON plan source');
  const document = JSON.parse(body);
  if (document?.task !== task || document.plan !== plan.id) throw new Error('JSON plan source belongs to another task or plan');
  return planDocumentSections(document.sections);
}

export function checkRoadmapProjection(model, canonical) {
  const {source, sourceProof, layers, ...projection} = model;
  if (!isDeepStrictEqual(projection, canonical)) {
    throw new Error('Viewer projection does not match the canonical roadmap');
  }
}

export function embeddedSnapshot(html, id) {
  const start = '<script type="application/json" id="' + id + '">';
  const text = String(html);
  const index = text.indexOf(start);
  const end = text.indexOf('</script>', index + start.length);
  if (index < 0 || end < 0) throw new Error('Missing ' + id + ' snapshot');
  return JSON.parse(text.slice(index + start.length, end));
}

export function git(root, ...args) {
  return execFileSync('git', args, {cwd: root, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024});
}

export const worktree = (cwd = process.cwd()) =>
  realpathSync(git(cwd, 'rev-parse', '--show-toplevel').toString().replace(/\r?\n$/, ''));

export function gitBase(root) {
  try {
    return git(root, 'rev-parse', '--verify', 'HEAD^{commit}').toString().trim();
  } catch (error) {
    // A symbolic HEAD pointing to a missing branch is a valid first-commit baseline.
    const head = git(root, 'symbolic-ref', '--quiet', 'HEAD').toString().trim();
    try {
      git(root, 'show-ref', '--verify', '--quiet', head);
    } catch (missing) {
      if (missing.status === 1) return null;
      throw missing;
    }
    throw error;
  }
}

export function normalizeScope(scope) {
  if (!Array.isArray(scope) || !scope.length) throw new Error('Specify task scope as repository-relative files or directories');
  return normalizePaths(scope);
}

function normalizePaths(scope) {
  if (!Array.isArray(scope)) throw new Error('Expected repository-relative paths');
  return [...new Set(scope.map(repoPath))].sort();
}

export function inScope(path, scope) {
  return scope.some(entry => path === entry || path.startsWith(entry + '/'));
}

const fields = bytes => bytes.toString().split('\0').filter(Boolean);

function worktreeFiles(root, scope, format) {
  const files = [];
  for (const path of [...new Set(fields(git(root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard')))].sort()) {
    if (!inScope(path, scope)) continue;
    let file;
    try {
      file = directPath(root, path, true);
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    const stats = lstatSync(file);
    const symlink = stats.isSymbolicLink();
    const mode = symlink ? '120000' : ((stats.mode & 0o111) ? '100755' : '100644');
    const bytes = symlink ? readlinkSync(file, {encoding: 'buffer'}) : readFileSync(file);
    const entry = {path, mode, sha256: sha256(bytes)};
    // Git supplies the staged identity, while the raw hash remains available for test witnesses.
    if (format === GIT_INVENTORY_FORMAT) {
      entry.blob = execFileSync('git', ['hash-object', symlink ? '--no-filters' : '--path=' + path, '--stdin'],
        {cwd: root, input: bytes, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe']}).trim();
    }
    files.push(entry);
  }
  return files;
}

function gitFiles(root, scope, entries, view, format) {
  const files = [];
  for (const entry of entries) {
    const separator = entry.indexOf('\t');
    const path = entry.slice(separator + 1);
    if (!inScope(path, scope)) continue;
    const metadata = entry.slice(0, separator).split(' ');
    const [mode, object, stage] = view === 'index' ? metadata : [metadata[0], metadata[2], '0'];
    if (stage !== '0' || !['100644', '100755', '120000'].includes(mode)) {
      throw new Error('Unmerged or unsupported ' + view + ' entry: ' + path);
    }
    const entryInfo = {path: repoPath(path), mode, sha256: sha256(git(root, 'cat-file', 'blob', object))};
    if (format === GIT_INVENTORY_FORMAT) entryInfo.blob = object;
    files.push(entryInfo);
  }
  return files;
}

function exactCommit(root, revision) {
  if (!gitObject.test(revision ?? '')) throw new Error('Supply a full Git commit ID');
  const commit = git(root, 'rev-parse', '--verify', revision + '^{commit}').toString().trim();
  if (commit !== revision) throw new Error('The supplied revision must identify a commit');
  return commit;
}

export function capture(root, scope, baseline, format) {
  scope = normalizeScope(scope);
  const version = format === undefined ? {} : {format};
  if (baseline === undefined) return {...version, base: gitBase(root), scope, files: worktreeFiles(root, scope, format)};
  const base = exactCommit(root, baseline);
  const entries = fields(git(root, 'ls-tree', '-r', '-z', base));
  return {...version, base, scope, files: gitFiles(root, scope, entries, 'commit', format)};
}

function wholeFileProof(reference, label) {
  repoPath(reference?.path);
  if (!digestPattern.test(reference.sha256 ?? '') || reference.begin !== undefined || reference.end !== undefined) {
    throw new Error('Expected a whole-file proof for ' + label);
  }
  return {path: reference.path, sha256: reference.sha256};
}

export function candidate(root, inventory, view = 'worktree', {revision, adoptPreexisting = []} = {}) {
  if (!['worktree', 'index', 'commit'].includes(view)) throw new Error('Candidate view must be worktree, index or commit');
  if (revision !== undefined && view !== 'commit') throw new Error('A recorded revision requires commit view');
  const head = revision === undefined ? gitBase(root) : exactCommit(root, revision);
  const base = inventory?.base;
  if (!Array.isArray(inventory?.files) || (base !== null && !gitObject.test(base ?? ''))) {
    throw new Error('Missing or invalid starting inventory for the Git base');
  }
  const format = inventory.format;
  if (format !== undefined && format !== GIT_INVENTORY_FORMAT) throw new Error('Unsupported starting inventory format');
  const identityField = format ? 'blob' : 'sha256';
  const sameFile = (a, b) => a?.[identityField] === b?.[identityField] && a?.mode === b?.mode;
  if (view === 'commit') {
    if (!head) throw new Error('No handoff commit exists');
    const [, ...parents] = git(root, 'rev-list', '--parents', '-n', '1', head).toString().trim().split(' ');
    if (parents.length !== (base === null ? 0 : 1) || (base !== null && parents[0] !== base)) {
      throw new Error('Handoff commit does not descend directly from the approved base');
    }
  } else if (base !== head) {
    throw new Error('Stale starting inventory for the Git base');
  }
  const scope = normalizeScope(inventory.scope);
  const adopted = new Set(normalizePaths(adoptPreexisting));
  if ([...adopted].some(path => !inScope(path, scope))) throw new Error('Adopted preexisting path is outside the approved scope');
  const before = new Map();
  for (const file of inventory.files) {
    if (!inScope(repoPath(file.path), scope) || before.has(canonicalWorkspacePath(file.path)) ||
        !['100644', '100755', '120000'].includes(file.mode) || !digestPattern.test(file.sha256) ||
        (format && !gitObject.test(file.blob ?? ''))) {
      throw new Error('Invalid starting inventory entry: ' + file.path);
    }
    before.set(canonicalWorkspacePath(file.path), file);
  }
  const original = view === 'worktree' && !adopted.size ? null : new Map(
    (base === null ? [] : capture(root, scope, base, format).files).map(file => [canonicalWorkspacePath(file.path), file])
  );
  for (const path of adopted) {
    if (original.has(path)) before.set(path, original.get(path));
    else before.delete(path);
  }
  let items;
  let gitChanges = [];
  if (view === 'worktree') {
    items = worktreeFiles(root, scope, format);
  } else {
    const entryCommand = view === 'index' ? ['ls-files', '--stage', '-z'] : ['ls-tree', '-r', '-z', head];
    const changesCommand = view === 'index' ? ['diff', '--cached', '--name-only', '--no-renames', '-z'] :
      base === null ? ['ls-tree', '-r', '--name-only', '-z', head] :
        ['diff', '--name-only', '--no-renames', '-z', base, head];
    gitChanges = fields(git(root, ...changesCommand));
    const outside = gitChanges.filter(path => !inScope(path, scope));
    if (outside.length) throw new Error(view + ' contains changed paths outside the approved scope: ' + outside.join(', '));
    const overlap = gitChanges.filter(path => !sameFile(before.get(path), original.get(path)));
    if (overlap.length) throw new Error(view + ' includes preexisting changes without explicit adoption: ' + overlap.join(', '));
    items = gitFiles(root, scope, fields(git(root, ...entryCommand)), view, format);
  }
  const after = new Map(items.map(file => [canonicalWorkspacePath(file.path), file]));
  const files = [];
  const paths = view === 'worktree' ? [...before.keys(), ...after.keys()] : gitChanges;
  for (const path of [...new Set(paths)].sort()) {
    const old = before.get(path);
    const next = after.get(path);
    if (sameFile(old, next)) continue;
    files.push({path, status: !next ? 'deleted' : old ? 'modified' : 'added',
      mode: next?.mode ?? null, sha256: next?.sha256 ?? null, ...(format ? {blob: next?.blob ?? null} : {})});
  }
  const taskPaths = new Set(files.map(file => file.path));
  const preexisting = gitChanges.filter(path => !taskPaths.has(path));
  if (preexisting.length) throw new Error(view + ' includes preexisting changes outside the reviewed task delta: ' + preexisting.join(', '));
  const identity = format ? {format, base, scope, files: files.map(({path, status, mode, blob}) => (
    {path, status, mode, blob}))} : {base, scope, files};
  return {base, files, digest: sha256(JSON.stringify(identity)),
    ...(view === 'commit' ? {commit: head} : {})};
}

function approval(decision, revision, label) {
  assertText(decision?.by, label + ' reviewer');
  assertText(decision?.reference, label + ' decision reference');
  if (decision.sha256 !== revision.sha256) throw new Error('Stale ' + label + ' approval');
}

function approvedVerifiers(verifiers, checks) {
  if (!verifiers || typeof verifiers !== 'object' || Array.isArray(verifiers) ||
      Object.keys(verifiers).length !== checks.length) {
    throw new Error('Declare one approved verifier per required Quality check');
  }
  return Object.fromEntries([...checks].sort().map(id => {
    const verifier = Object.hasOwn(verifiers, id) ? verifiers[id] : null;
    const fields = Object.keys(verifier ?? {});
    if (fields.length !== 1 || !['command', 'job', 'reviewer'].includes(fields[0])) {
      throw new Error('Declare the approved command, hosted job, or reviewer for ' + id);
    }
    const [field] = fields;
    return [id, {[field]: assertText(verifier[field], 'approved verifier for ' + id)}];
  }));
}

export const qualityMetricComparators = Object.freeze({
  '<': (value, target) => value < target,
  '<=': (value, target) => value <= target,
  '=': (value, target) => value === target,
  '>=': (value, target) => value >= target,
  '>': (value, target) => value > target,
});

export function qualitySchedule(roadmap) {
  if(roadmap?.kind==='milestone-roadmap')return qualitySchedule(milestoneRuleView(roadmap));
  const rules = roadmap?.gates?.quality;
  if (!Array.isArray(rules) || !rules.some(rule =>
    rule?.enforceAt !== undefined || rule?.guardrail !== undefined || rule?.testTargets !== undefined ||
    rule?.decisionBy !== undefined || rule?.metric !== undefined)) {
    return undefined;
  }
  const tasks = new Set(roadmap.tasks.map(task => task.id));
  const ids = new Set();
  for (const rule of rules) {
    const id = assertText(rule?.id, 'Quality rule ID');
    if (ids.has(id)) throw new Error('Duplicate Quality rule ID: ' + id);
    ids.add(id);
    if (!['test-first', 'implementation-exit', 'quality-gate'].includes(rule.enforceAt)) {
      throw new Error('Declare the Quality enforcement point for ' + id);
    }
    if (!Array.isArray(rule.tasks) || new Set(rule.tasks).size !== rule.tasks.length) {
      throw new Error('Declare distinct task IDs for Quality rule ' + id);
    }
    for (const task of rule.tasks) {
      if (!tasks.has(task)) throw new Error('Quality rule ' + id + ' refers to unknown task ' + task);
    }
    if (rule.enforceAt === 'test-first') {
      if (!['red-evidence', 'protected-tests'].includes(rule.guardrail)) {
        throw new Error('Declare the test-first guardrail for Quality rule ' + id);
      }
    } else if (rule.guardrail !== undefined) {
      throw new Error('Quality rule ' + id + ' may declare a guardrail only at test-first');
    }
    if (rule.testTargets !== undefined) {
      if (rule.enforceAt === 'test-first') throw new Error('Named test targets must apply after RED: ' + id);
      roadmapTestTargets(rule.testTargets);
    }
    if (rule.metric !== undefined) {
      const {operator, target, unit} = rule.metric ?? {};
      if (rule.enforceAt === 'test-first') throw new Error('Quality metric must apply after RED for ' + id);
      if (typeof operator !== 'string' || !Object.hasOwn(qualityMetricComparators, operator) ||
          !Number.isFinite(target)) {
        throw new Error('Quality metric requires a valid comparison and finite target for ' + id);
      }
      assertText(unit, 'unit for Quality metric ' + id);
    }
    if (rule.decisionBy !== undefined) {
      if (rule.enforceAt !== 'quality-gate') throw new Error('The final human decision belongs at Quality: ' + id);
      assertText(rule.decisionBy, 'final Quality reviewer for ' + id);
    }
  }
  return rules;
}

export function designReviewers(roadmap) {
  if(roadmap?.kind==='milestone-roadmap')return designReviewers(milestoneRuleView(roadmap));
  const rules = (roadmap.gates?.approve ?? []).filter(rule => rule?.designApproval !== undefined);
  const reviewers = new Map();
  if (!rules.length) return reviewers;
  const tasks = new Set(roadmap.tasks.map(task => task.id));
  const ids = new Set();
  for (const rule of rules) {
    const id = assertText(rule.id, 'Design approval rule ID');
    if (ids.has(id)) throw new Error('Duplicate Design approval rule ID: ' + id);
    ids.add(id);
    if (rule.designApproval !== true) throw new Error('Design approval rule must declare designApproval: true');
    if (!Array.isArray(rule.tasks) || new Set(rule.tasks).size !== rule.tasks.length) {
      throw new Error('Declare distinct task IDs for Design approval rule ' + id);
    }
    const reviewer = assertText(rule.decider, 'Design reviewer for ' + id);
    for (const task of rule.tasks.length ? rule.tasks : tasks) {
      if (!tasks.has(task)) throw new Error('Design approval rule ' + id + ' refers to unknown task ' + task);
      if (reviewers.has(task) && reviewers.get(task) !== reviewer) {
        throw new Error('Conflicting Design reviewers for ' + task);
      }
      reviewers.set(task, reviewer);
    }
  }
  return reviewers;
}

export function frozenDesign(data, task, revision) {
  const {snapshotSha256, ...snapshot} = data;
  if (snapshot.schemaVersion !== 1 || snapshot.task !== task || snapshot.revision !== revision ||
      !Number.isFinite(Date.parse(snapshot.recordedAt)) || sha256(reviewJson(snapshot)) !== snapshotSha256) {
    throw new Error('Design revision does not match its frozen digest');
  }
  return snapshot;
}

const designArtifactPath = /^\.hamon\/evidence\/design-review\/([A-Za-z0-9][A-Za-z0-9._-]*)\/([A-Za-z0-9][A-Za-z0-9._-]*)\.json$/;
const designDecisionId = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function architectureDecisions(root, design) {
  const records = design.architectureDecisions;
  if (records === undefined) return;
  if (!Array.isArray(records) || !records.length) throw new Error('Expected at least one architecture decision');
  const ids = new Set();
  const replaced = new Set();
  const nodes = new Map((design.system?.nodes ?? []).map(node => [node.id, node]));
  return records.map(record => {
    const {id, title, owner, context, choice, rationale, tradeoff, components, verification, revisit, alternatives, supersedes} = record ?? {};
    if (typeof id !== 'string' || !designDecisionId.test(id) || ids.has(id.toLowerCase())) {
      throw new Error('Architecture decisions need distinct filename-safe IDs');
    }
    ids.add(id.toLowerCase());
    const text = Object.fromEntries(Object.entries({title, owner, context, choice, rationale, tradeoff})
      .map(([key, value]) => [key, assertText(value, 'architecture decision ' + key)]));
    if (!Array.isArray(components) || !components.length || new Set(components).size !== components.length ||
        components.some(node => !nodes.has(node))) {
      throw new Error('Architecture decision components must name distinct System Design nodes: ' + id);
    }
    if (!Array.isArray(verification) || !verification.length) {
      throw new Error('Architecture decision needs a saved System Design check: ' + id);
    }
    const checks = verification.map(({node, check} = {}) => {
      if (!components.includes(node) || !nodes.get(node).checks?.includes(check)) {
        throw new Error('Architecture decision verification must name a saved System Design check on an affected component: ' + id);
      }
      return {node, check};
    });
    if (new Set(checks.map(({node, check}) => JSON.stringify([node, check]))).size !== checks.length) {
      throw new Error('Duplicate architecture decision verification: ' + id);
    }
    let options;
    if (alternatives !== undefined) {
      if (!Array.isArray(alternatives) || !alternatives.length) throw new Error('Expected architecture decision alternatives: ' + id);
      options = alternatives.map(option => ({choice: assertText(option?.choice, 'alternative choice'),
        reason: assertText(option?.reason, 'reason for the alternative')}));
    }
    let previous;
    if (supersedes !== undefined) {
      const priorId = supersedes?.id;
      const artifact = wholeFileProof(supersedes?.artifact, 'superseded architecture decision');
      const task = designArtifactPath.exec(canonicalWorkspacePath(artifact.path))?.[1];
      const key = canonicalWorkspacePath(artifact.path) + '#' + priorId;
      if (!task || typeof priorId !== 'string' || !designDecisionId.test(priorId) || replaced.has(key) ||
          records.some(item => typeof item?.id === 'string' && item.id.toLowerCase() === priorId.toLowerCase())) {
        throw new Error('Supersede a distinct decision from an earlier frozen Design revision: ' + id);
      }
      const prior = readTaskDesign(root, artifact, task);
      if (!prior.design.architectureDecisions?.some(item => item.id === priorId)) {
        throw new Error('Superseded architecture decision is missing from its frozen Design revision: ' + priorId);
      }
      replaced.add(key);
      previous = {id: priorId, artifact};
    }
    return {id, ...text, components, verification: checks,
      ...(revisit === undefined ? {} : {revisit: assertText(revisit, 'architecture decision revisit condition')}),
      ...(options === undefined ? {} : {alternatives: options}), ...(previous === undefined ? {} : {supersedes: previous})};
  });
}

export function designDecision(data, designSha256) {
  const {outcome, by, reference} = data;
  if (data.designSha256 !== designSha256 || !['approved', 'changes-requested'].includes(outcome)) {
    throw new Error('Expected a review decision for this exact Design digest');
  }
  assertText(by, 'Design reviewer');
  assertText(reference, 'Design decision reference');
  return {designSha256, outcome, by, reference};
}

export function designTraces(design, roadmap, taskId, quality) {
  const {traceability} = design;
  if (traceability === undefined) return [];
  if (!Array.isArray(traceability) || !traceability.length) throw new Error('Design traceability needs at least one row');
  const nodes = new Map((design.system?.nodes ?? []).map(node => [node.id, node]));
  const criteria = new Set(roadmap?.tasks.find(task => task.id === taskId)?.acceptance);
  const rules = new Map((roadmap?.gates?.quality ?? []).filter(rule =>
    rule.testTargets && (!rule.tasks?.length || rule.tasks.includes(taskId))).map(rule => [rule.id, rule.testTargets]));
  const seen = new Set();
  return traceability.map(row => {
    const {criterion, node, check, qualityRule, testCases, testScenarios} = row ?? {};
    const checks = nodes.get(node)?.checks;
    if (!Array.isArray(checks) || typeof check !== 'string' || !checks.includes(check)) {
      throw new Error('Design trace must name a saved System Design node and check');
    }
    if (!criteria.has(criterion)) throw new Error('Design trace criterion must match the task in its governing roadmap');
    const targets = rules.get(qualityRule);
    if (!targets) throw new Error('Design trace needs a task Quality rule with named test targets: ' + qualityRule);
    if (testCases === undefined && testScenarios === undefined) throw new Error('Design trace needs planned case or scenario IDs');
    const key = JSON.stringify([criterion, node, check, qualityRule]);
    if (seen.has(key)) throw new Error('Duplicate Design trace for ' + node + ' · ' + check);
    seen.add(key);
    const planned = quality && Object.hasOwn(quality.testTargets ?? {}, qualityRule) ? quality.testTargets[qualityRule] : undefined;
    for (const [kind, ids] of [['cases', testCases], ['scenarios', testScenarios]]) {
      if (ids === undefined) continue;
      if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length ||
          ids.some(id => typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id))) {
        throw new Error('Design trace needs distinct planned IDs for ' + kind);
      }
      if (!Object.hasOwn(targets, kind)) throw new Error('Design trace Quality rule ' + qualityRule + ' has no target for ' + kind);
      const expected = planned?.[kind]?.ids;
      const missing = quality && ids.find(id => !Array.isArray(expected) || !expected.includes(id));
      if (missing) throw new Error('Design trace ID ' + missing + ' is missing from plan Quality rule ' + qualityRule);
    }
    return {criterion, node, check, qualityRule, testCases, testScenarios};
  });
}

export function readTaskDesign(root, reference, taskId) {
  const artifact = wholeFileProof(reference, 'Design artifact');
  const match = designArtifactPath.exec(canonicalWorkspacePath(artifact.path));
  if (match?.[1] !== taskId) throw new Error('Design artifact must belong to task ' + taskId);
  const [, task, revision] = match;
  const {design} = frozenDesign(JSON.parse(verifyProof(root, artifact)), task, revision);
  return {artifact, design, revision};
}

function planDesignApproval(root, record, reviewed) {
  const reviewer = designReviewers(reviewed).get(record.task);
  if (!record.plan.design) {
    if (reviewer !== undefined) throw new Error('Missing required Design approval for task ' + record.task);
    return;
  }
  if (!(record.schemaVersion >= 3)) throw new Error('Linked Design evidence needs workflow schemaVersion 3 or later');
  const task = record.task;
  const {artifact, design, revision} = readTaskDesign(root, record.plan.design.artifact, task);
  // Earlier advisory attachments were not part of the approved terms.
  if (reviewer === undefined && design?.traceability === undefined && design?.architectureDecisions === undefined) return;
  if (canonicalWorkspacePath(design?.roadmapArtifact) !== canonicalWorkspacePath(record.roadmap.artifact.path) ||
      design.roadmapSha256 !== record.roadmap.artifact.sha256) {
    throw new Error('Design revision must match the accepted roadmap artifact');
  }
  verifyProof(root, design.sourceProof);
  architectureDecisions(root, design);
  designTraces(design, reviewed, task, record.quality);
  if (reviewer === undefined) return {artifact, roadmapSha256: record.roadmap.artifact.sha256};
  const decision = wholeFileProof(record.plan.design.decision, 'Design decision');
  if (canonicalWorkspacePath(decision.path) !== '.hamon/evidence/design-review/' + task + '/decisions/' + revision + '.json') {
    throw new Error('Design decision must belong to the same frozen revision');
  }
  const saved = designDecision(JSON.parse(verifyProof(root, decision)), artifact.sha256);
  if (saved.by !== reviewer) throw new Error('Design reviewer must be ' + reviewer);
  if (saved.outcome !== 'approved') throw new Error('Design changes requested for ' + revision);
  return {artifact, decision, roadmapSha256: record.roadmap.artifact.sha256};
}

export function termsDigest(record, qualityRoadmapDigest, designApproval) {
  return sha256(JSON.stringify(planTerms(record, qualityRoadmapDigest, designApproval)));
}

function requirementsTerms(record) {
  const plan = record.plan ?? {};
  if (!(record.schemaVersion >= 6)) {
    if (plan.requirements !== undefined || plan.requirementsMode !== undefined) throw new Error('Requirements fields need workflow schemaVersion 6');
    return {};
  }
  if (plan.requirementsMode === 'legacy-roadmap') {
    if (plan.requirements !== undefined) throw new Error('Legacy mode cannot carry requirements');
    return {requirementsMode: 'legacy-roadmap'};
  }
  if (plan.requirementsMode !== undefined || !plan.requirements) throw new Error('Schema 6 needs requirements or explicit legacy-roadmap mode');
  return {requirements: {revision: wholeFileProof(plan.requirements.revision, 'requirements revision'), acceptance: wholeFileProof(plan.requirements.acceptance, 'requirements acceptance')}};
}

function verifyPlanRequirements(root, record, model) {
  const binding = verifyTaskRequirements(root, model, record.task);
  if (binding) {
    if (!(record.schemaVersion >= 6) || record.plan.requirementsMode !== undefined || !isDeepStrictEqual(record.plan.requirements, binding)) throw new Error('Handoff roadmap requires matching requirements in workflow schemaVersion 6');
  } else if (record.plan.requirements !== undefined || (record.schemaVersion >= 6 && record.plan.requirementsMode !== 'legacy-roadmap')) {
    throw new Error('Legacy roadmap requires explicit legacy mode and no requirements binding');
  }
}

function planTerms(record, qualityRoadmapDigest, designApproval) {
  if (record.schemaVersion !== undefined && ![2, 3, 4, 5, 6].includes(record.schemaVersion)) {
    throw new Error('Unsupported workflow schemaVersion');
  }
  const current = record.schemaVersion >= 2;
  const decisionBy = record.schemaVersion >= 3 && record.quality?.decisionBy !== undefined
    ? assertText(record.quality.decisionBy, 'approved Quality decision reviewer') : undefined;
  const scope = normalizeScope(record.plan?.scope);
  const endpoint = assertText(record.plan?.endpoint, 'Git endpoint');
  if (record.plan.paperOnly !== undefined && typeof record.plan.paperOnly !== 'boolean') {
    throw new Error('Plan paperOnly must be a boolean');
  }
  const checks = record.quality?.checks;
  if (!Array.isArray(checks) || !checks.length || new Set(checks).size !== checks.length) {
    throw new Error('Specify distinct required Quality check IDs');
  }
  if (!record.inventory || JSON.stringify(normalizeScope(record.inventory.scope)) !== JSON.stringify(scope)
      || !Array.isArray(record.inventory.files)) throw new Error('Capture the approved scope inventory before approval');
  if (current && record.inventory.format !== GIT_INVENTORY_FORMAT) throw new Error('Capture a Git-normalized starting inventory');
  const verifiers = current || record.quality.verifiers !== undefined ? approvedVerifiers(record.quality.verifiers, checks) : undefined;
  const paths = {};
  for (const key of ['testPaths', 'productionPaths', 'nonCodePaths']) {
    if (current && key !== 'nonCodePaths' && !Array.isArray(record.quality[key])) throw new Error('Declare quality.' + key);
    if (record.quality[key] === undefined) continue;
    const entries = normalizePaths(record.quality[key]);
    if (current && entries.some(path => !inScope(path, scope))) throw new Error('quality.' + key + ' exceeds the approved scope');
    paths[key] = entries;
  }
  const testTerms = record.schemaVersion >= 3 ? testEvidenceTerms(record.quality) : {};
  if (record.schemaVersion >= 3) {
    if (paths.productionPaths.length && !testTerms.red) throw new Error('Production changes need an approved RED assertion');
    for (const {path} of Object.values(testTerms.red?.assertions ?? {})) {
      if (!inScope(repoPath(path), paths.testPaths)) throw new Error('RED assertion path is outside the approved tests: ' + path);
    }
    for (const id of Object.keys(testTerms.testTargets ?? {})) {
      if (verifiers[id]?.reviewer !== undefined) throw new Error('Named tests need a command or hosted job: ' + id);
    }
  }
  const endpointKind = record.plan.endpointKind ?? 'worktree';
  if (!['worktree', 'commit', 'push', 'pull-request', 'merge'].includes(endpointKind)) throw new Error('Invalid Git endpoint kind');
  if (['push', 'pull-request', 'merge'].includes(endpointKind)) {
    let target;
    try { target = new URL(endpoint); } catch { /* Report the endpoint format below. */ }
    if (target?.protocol !== 'https:' || target.username || target.password || target.search ||
        target.pathname === '/' || !/^#refs\/heads\/.+/.test(target.hash)) {
      throw new Error('A hosted Git endpoint needs an HTTPS repository URL followed by #refs/heads/BRANCH');
    }
  }
  let prerequisites;
  if (record.prerequisites !== undefined) {
    if (!record.prerequisites || typeof record.prerequisites !== 'object' || Array.isArray(record.prerequisites)) {
      throw new Error('Expected prerequisite task IDs and handoff proofs');
    }
    prerequisites = Object.fromEntries(Object.keys(record.prerequisites).sort().map(id => {
      assertText(id, 'prerequisite task ID');
      return [id, wholeFileProof(record.prerequisites[id], 'prerequisite handoff ' + id)];
    }));
  }
  const carryForward = record.plan.carryForwardPrerequisites;
  if (carryForward !== undefined && !Array.isArray(carryForward)) {
    throw new Error('Expected prerequisite task IDs to carry forward');
  }
  return {task: assertText(record.task, 'task ID'),
    roadmap: assertText(record.roadmap?.id, 'roadmap version'), plan: assertText(record.plan?.id, 'plan version'),
    ...(record.plan.paperOnly === undefined ? {} : {paperOnly: record.plan.paperOnly}),
    scope, endpoint, endpointKind, checks: checks.map(id => assertText(id, 'check ID')).sort(),
    allowLegacyDisposition: record.quality.allowLegacyDisposition === true, inventory: record.inventory,
    ...(verifiers === undefined ? {} : {verifiers}),
    ...(record.plan.adoptPreexisting === undefined ? {} : {adoptPreexisting: normalizePaths(record.plan.adoptPreexisting)}),
    ...paths,
    ...(record.quality.policy === undefined ? {} : {policy: wholeFileProof(record.quality.policy, 'guardrail policy')}),
    ...(carryForward === undefined ? {} : {carryForwardPrerequisites: [...new Set(carryForward.map(
      id => assertText(id, 'prerequisite task ID to carry forward')))].sort()}),
    ...(prerequisites === undefined ? {} : {prerequisites}),
    ...(qualityRoadmapDigest === undefined ? {} : {qualityRoadmapDigest}),
    ...(designApproval === undefined ? {} : {designApproval}),
    ...(decisionBy === undefined ? {} : {decisionBy}),
    ...testTerms,
    ...requirementsTerms(record),
    ...(current ? {schemaVersion: record.schemaVersion} : {})};
}

export function reviewedRoadmap(root, roadmap) {
  const canonical = roadmapSourceModel(root, roadmap.source);
  const reviewed = embeddedSnapshot(verifyProof(root, roadmap.artifact), 'roadmap-data');
  if (roadmap.artifact.begin !== undefined || roadmap.artifact.end !== undefined ||
      reviewed.version !== roadmap.id || reviewed.sourceProof?.sha256 !== roadmap.source.sha256 ||
      ['path', 'begin', 'end'].some(key => reviewed.sourceProof?.[key] !== roadmap.source[key])) {
    throw new Error('Roadmap viewer does not match the approved source revision');
  }
  if (canonical) checkRoadmapProjection(reviewed, canonical);
  for (const decision of reviewed.decisions ?? []) decisionTriage(decision, {legacyBlocking:Boolean(decision.tasks?.length)});
  if (reviewed.paperOnly !== undefined && typeof reviewed.paperOnly !== 'boolean') {
    throw new Error('Roadmap paperOnly must be a boolean');
  }
  verifyRoadmapRequirements(root, reviewed);
  return reviewed;
}

export function checkRoadmapApproval(root, roadmap) {
  assertText(roadmap?.id, 'roadmap version');
  const reviewed = reviewedRoadmap(root, roadmap);
  approval(roadmap.approval, roadmap.source, 'roadmap');
  if (roadmap.approval.artifactSha256 !== roadmap.artifact.sha256) throw new Error('Stale roadmap artifact approval');
  return reviewed;
}

export function roadmapTaskBlocker(roadmap, task) {
  if (roadmap.paperOnly) return 'Promote the paper-only roadmap before delivery';
  if (!['ready', 'in-progress'].includes(task.status)) {
    return 'Task ' + task.id + ' is not eligible for delivery (roadmap status: ' + task.status + ')';
  }
  if (!Array.isArray(task.acceptance) || !task.acceptance.length ||
      task.acceptance.some(criterion => typeof criterion !== 'string' || !criterion.trim())) {
    return 'Task ' + task.id + ' needs verifiable acceptance criteria in the accepted roadmap';
  }
  const hold = blockingDecisionForTask(roadmap, task.id);
  if (hold) return (hold.dependency ? 'A prerequisite has an open roadmap decision for ' + hold.task : 'An open roadmap decision') + ' blocks task ' + task.id;
}

function planQualitySchedule(record, reviewed) {
  const rules = qualitySchedule(reviewed);
  const plannedTargets = record.schemaVersion >= 3 ? record.quality?.testTargets : undefined;
  if (rules === undefined && plannedTargets === undefined) return {};
  if (!(record.schemaVersion >= 2)) throw new Error('Scheduled Quality rules require workflow schemaVersion 2 or later');
  const implementationChecks = [];
  const metrics = new Map();
  const matchedTargets = new Set();
  for (const {id, tasks, enforceAt, testTargets, decisionBy, metric} of rules ?? []) {
    if ((tasks.length && !tasks.includes(record.task)) || enforceAt === 'test-first') continue;
    if (!record.quality?.checks?.includes(id)) throw new Error('Missing required Quality check: ' + id);
    if (metric !== undefined) metrics.set(id, metric);
    if (enforceAt === 'implementation-exit') {
      assertText(record.quality?.verifiers?.[id]?.command, id + ' local command verifier');
      implementationChecks.push(id);
    }
    if (decisionBy !== undefined && (!(record.schemaVersion >= 3) || record.quality.decisionBy !== decisionBy)) {
      throw new Error('Plan Quality decision reviewer does not match the accepted roadmap for ' + id);
    }
    if (testTargets !== undefined) {
      if (!(record.schemaVersion >= 3)) throw new Error('Named test targets require workflow schemaVersion 3 or later');
      const approved = roadmapTestTargets(testTargets);
      const planned = Object.hasOwn(plannedTargets ?? {}, id) ? plannedTargets[id] : undefined;
      if (Object.keys(planned ?? {}).length !== Object.keys(approved).length ||
          Object.entries(approved).some(([kind, minimum]) => {
            const target = planned?.[kind];
            return !Array.isArray(target?.ids) || target.minimumPassed !== (minimum === 'all' ? target.ids.length : minimum);
          })) {
        throw new Error('Plan test targets do not match the accepted roadmap for ' + id);
      }
      matchedTargets.add(id);
    }
  }
  for (const id of Object.keys(plannedTargets ?? {})) {
    if (!matchedTargets.has(id)) throw new Error('Named test targets need an accepted roadmap rule: ' + id);
  }
  return {qualityRoadmapDigest: record.roadmap.artifact.sha256, implementationChecks, metrics};
}

export function reviewedPlanTerms(root, record, {compare = false} = {}) {
  if (isJsonPlanSource(record.plan?.source)) reviewedPlanDocument(root, record.task, record.plan);
  const reviewed = reviewedRoadmap(root, record.roadmap);
  verifyPlanRequirements(root, record, reviewed);
  const {qualityRoadmapDigest} = planQualitySchedule(record, reviewed);
  const design = planDesignApproval(root, record, reviewed);
  const terms = planTerms(record, qualityRoadmapDigest, design);
  const result = {sha256: sha256(JSON.stringify(terms)), designArtifact: design?.artifact};
  if (!compare) return result;
  // Keep the exact approval hash while comparing the reviewable terms independently of the plan ID.
  const {plan, paperOnly, ...content} = terms;
  return {...result, comparison: {...content, paperOnly: paperOnly === true}};
}

export function reviewedTermsDigest(root, record) {
  return reviewedPlanTerms(root, record).sha256;
}

export function checkApprovals(root, record, {live = false} = {}) {
  assertText(record?.task, 'task ID');
  assertText(record.roadmap?.id, 'roadmap version');
  assertText(record.plan?.id, 'plan version');
  const {roadmap, plan} = record;
  const reviewed = checkRoadmapApproval(root, roadmap);
  verifyPlanRequirements(root, record, reviewed);
  const entries = Array.isArray(reviewed.tasks) ? reviewed.tasks.filter(task => task?.id === record.task) : [];
  if (entries.length !== 1) throw new Error('Approved task must appear exactly once in the accepted roadmap');
  const [task] = entries;
  if (live) {
    const blocker = roadmapTaskBlocker(reviewed, task);
    if (blocker) throw new Error(blocker);
    if (plan.paperOnly === true) throw new Error('Promote the paper-only plan before delivery');
  }
  const dependencies = task.dependencies;
  if (!Array.isArray(dependencies) || dependencies.some(id =>
    typeof id !== 'string' || id === record.task || !reviewed.tasks.some(task => task?.id === id)) ||
    new Set(dependencies).size !== dependencies.length) {
    throw new Error('Invalid prerequisite list in the accepted roadmap');
  }
  if (isJsonPlanSource(plan.source)) reviewedPlanDocument(root, record.task, plan);
  else verifyProof(root, plan.source);
  approval(plan.approval, plan.source, 'plan');
  if (plan.approval.roadmapSha256 !== roadmap.source.sha256) throw new Error('Stale roadmap evidence in plan approval');
  const {qualityRoadmapDigest, implementationChecks, metrics} = planQualitySchedule(record, reviewed);
  const designApproval = planDesignApproval(root, record, reviewed);
  if (plan.approval.termsSha256 !== termsDigest(record, qualityRoadmapDigest, designApproval)) {
    throw new Error('Stale approval for the task plan terms');
  }
  if (plan.carryForwardPrerequisites?.some(id => !dependencies.includes(id))) {
    throw new Error('A carried-forward task must be a prerequisite in the accepted roadmap');
  }
  const approved = {task: record.task, roadmap: roadmap.id, plan: plan.id, dependencies,
    ...(reviewed.paperOnly || plan.paperOnly ? {paperOnly: true} : {}),
    scope: normalizeScope(plan.scope), termsSha256: plan.approval.termsSha256,
    base: record.inventory.base, startingFiles: record.inventory.files.map(file => repoPath(file.path)),
    roadmapSha256: roadmap.source.sha256, planSha256: plan.source.sha256,
    ...(implementationChecks === undefined ? {} : {implementationChecks}),
    ...(record.schemaVersion >= 3 ? {testRed: testEvidenceTerms(record.quality).red} : {}),
    ...(record.schemaVersion === undefined ? {} : {schemaVersion: record.schemaVersion})};
  // The approved thresholds are consumed by gate checks, separate from the serialized approval summary.
  if (metrics?.size) Object.defineProperty(approved, 'metrics', {value: metrics});
  if (designApproval) Object.defineProperty(approved, 'designArtifact', {value: designApproval.artifact});
  Object.defineProperty(approved, 'acceptance', {value: task.acceptance});
  Object.defineProperty(approved, 'roadmapModel', {value: reviewed});
  return approved;
}
