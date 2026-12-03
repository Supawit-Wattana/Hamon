import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markCurrentApprovals } from '../scripts/review-approvals.mjs';

const snapshot = (id, group, status, extra = {}) => ({id, version: id, group, status, ...extra});
const state = items => items.map(item => item.approvalState);
const review = input => ({roadmap: [], plan: [], design: [], architecture: [], infrastructure: [], ...input});

test('uses verified numbered approvals and an exact Design binding without guessing from display dates', () => {
  const proof = {path: 'preferred', sha256: 'a'.repeat(64)};
  const roadmap = [snapshot('R1', 'reports', 'Accepted'), snapshot('R2', 'reports', 'Accepted', {paperOnly: true}),
    snapshot('R3', 'reports', 'Draft'), snapshot('trial-a', 'custom', 'Accepted', {time: '2026-01-01'}),
    snapshot('trial-b', 'custom', 'Accepted', {time: '2026-02-01'})];
  const plan = [snapshot('P1', 'CSV', 'Approved', {task: 'CSV', designArtifact: proof})];
  const design = [snapshot('D9', 'other', 'Approved', {task: 'other'}), snapshot('D10', 'other', 'Approved', {task: 'other'}),
    snapshot('preferred', 'CSV', 'Approved', {task: 'CSV', artifact: proof.path + ' · ' + proof.sha256}),
    snapshot('alternative', 'CSV', 'Approved', {task: 'CSV'})];
  const warnings = [];
  markCurrentApprovals(review({roadmap, plan, design}), new Map(), new Map(), warnings);
  assert.deepEqual(state(roadmap), ['current', 'paper-only', undefined, 'conflict', 'conflict']);
  assert.deepEqual(state(design), ['previous', 'current', 'current', 'previous']);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Roadmap.*custom.*Workspace owner.*trial-a.*trial-b/);
});

test('uses final Quality and exact candidate bindings while keeping ambiguous stacks unresolved', () => {
  const digest = 'a'.repeat(64);
  const candidate = (id, group, task, workflow, qualityCandidate, finalQualityVerified = true) =>
    snapshot(id, group, 'Saved candidate', {task, workflow, qualityCandidate, finalQualityVerified});
  const architecture = [candidate('C1', 'CSV', 'CSV', 'p1', 'old'), candidate('C2', 'CSV', 'CSV', 'p2', 'new'),
    candidate('C2-copy', 'CSV', 'CSV', 'p2', 'new'), candidate('C3', 'CSV', 'CSV', 'p3', 'pre-commit', false)];
  architecture[1].artifact = 'C2 · ' + digest;
  const infrastructure = [candidate('I1', 'workspace:staging', 'CSV', 'p2', 'new'),
    candidate('I2', 'workspace:staging', 'DROP', 'p4', 'other'),
    candidate('I1', 'workspace:prod', 'DROP', 'p4', 'other')];
  const checkpoints = new Map([['CSV', {workflow: 'p2', candidate: 'new'}], ['DROP', {workflow: 'p4', candidate: 'other'}]]);
  const records = new Map([['p2', {architecture: {candidate: {path: 'C2', sha256: digest}}}]]);
  const warnings = [];
  markCurrentApprovals(review({architecture, infrastructure}), checkpoints, records, warnings);
  assert.deepEqual(state(architecture), ['previous', 'current', 'previous', undefined]);
  assert.deepEqual(state(infrastructure), ['conflict', 'conflict', 'current']);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Infrastructure.*workspace:staging.*I1.*I2/);
});
