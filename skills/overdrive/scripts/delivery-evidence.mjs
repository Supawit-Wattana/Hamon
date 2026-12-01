import { assertText, embeddedSnapshot, inScope, repoPath, verifyProof } from './evidence.mjs';

function checkWholeFile(root, proof, label) {
  if (!proof || proof.begin !== undefined || proof.end !== undefined) {
    throw new Error('Missing whole-file proof for ' + label);
  }
  return verifyProof(root, proof);
}

export function verifyQualityDecision(root, proof, {record, workflow, candidate}) {
  const saved = JSON.parse(checkWholeFile(root, proof, 'Quality decision'));
  if (saved?.task !== record.task || saved.workflow !== workflow || saved.candidate !== candidate ||
      saved.planSha256 !== record.plan.source.sha256 || saved.termsSha256 !== record.plan.approval.termsSha256 ||
      !['approved', 'changes-requested'].includes(saved.outcome)) {
    throw new Error('Quality decision does not match this candidate or approved plan');
  }
  const by = assertText(saved.by, 'Quality reviewer');
  if (record.schemaVersion === 3 && record.quality.decisionBy !== undefined && by !== record.quality.decisionBy) {
    throw new Error('Quality decision does not match the approved reviewer');
  }
  return {outcome: saved.outcome, by, reference: assertText(saved.reference, 'Quality decision reference')};
}

export function verifyFindings(root, proof, {record, workflow, candidate}) {
  const saved = JSON.parse(checkWholeFile(root, proof, 'candidate findings'));
  if (saved?.task !== record.task || saved.workflow !== workflow || saved.candidate !== candidate ||
      saved.planSha256 !== record.plan.source.sha256 || saved.termsSha256 !== record.plan.approval.termsSha256) {
    throw new Error('Findings proof does not match this candidate or approved plan');
  }
  if (!Array.isArray(saved.findings)) throw new Error('Expected a list of candidate findings');
  const ids = new Set();
  const unresolved = [];
  for (const finding of saved.findings) {
    const id = assertText(finding?.id, 'finding ID');
    if (ids.has(id)) throw new Error('Duplicate finding ID: ' + id);
    ids.add(id);
    const {blocking, disposition, reference} = finding;
    if (typeof blocking !== 'boolean' || !['open', 'fixed', 'disproved', 'deferred'].includes(disposition)) {
      throw new Error('Invalid candidate finding: ' + id);
    }
    if (disposition !== 'open' || reference !== undefined) assertText(reference, 'finding reference for ' + id);
    if (blocking && (disposition === 'open' || disposition === 'deferred')) {
      unresolved.push(id + ' (' + disposition + ')');
    }
  }
  if (unresolved.length) throw new Error('Unresolved blocking findings: ' + unresolved.join(', '));
  return saved.findings;
}

export function verifyArchitecture(root, record, workflow, phase, current) {
  const implementation = phase === 'implementation';
  const label = implementation ? 'pre-edit implementation map' : 'candidate architecture review';
  const proof = record.architecture?.[phase];
  const bytes = checkWholeFile(root, proof, label);
  const expectedFolder = '.overdrive/evidence/architecture-review/' + record.task + '/';
  if (!repoPath(proof.path).startsWith(expectedFolder) || !proof.path.endsWith('/index.html')) {
    throw new Error('Expected a frozen ' + label + ' for this task');
  }
  const map = embeddedSnapshot(bytes, 'architecture-data');
  const identity = map.candidate;
  if (map.task !== record.task || map.plan !== record.plan.id || map.workflow !== workflow ||
      (map.phase === 'implementation') !== implementation || identity?.base !== record.inventory.base ||
      identity.approvedTerms !== record.plan.approval.termsSha256) {
    throw new Error('Saved ' + label + ' does not match the approved task');
  }
  if (!implementation) {
    if (identity.qualityDigest !== current.digest) throw new Error('Saved candidate architecture review is stale');
    return;
  }
  if (!Array.isArray(identity.files)) throw new Error('Implementation map lacks its starting file inventory');
  const starting = new Map(record.inventory.files.map(file => [file.path, file]));
  for (const file of identity.files) {
    if (!inScope(repoPath(file.path), record.inventory.scope)) continue;
    const before = starting.get(file.path);
    if (before ? file.status === 'planned' || file.sha256 !== before.sha256 || file.mode !== before.mode :
      file.status !== 'planned' || file.sha256 !== null || file.mode !== null) {
      throw new Error('Implementation map differs from the approved starting inventory: ' + file.path);
    }
  }
}
