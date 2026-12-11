import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadReviewPage } from '../../overdrive/scripts/review-page.mjs';
import { closeLayoutWorker, prepareReviewLayouts } from '../../spin-review/scripts/review-layout.mjs';

function practiceEvidence() {
  const task = 'CSV-DATE-RANGE-1F23F664AF9F';
  const path = 'src/reports/csv-filter.js';
  const criterion = 'Include both boundary days in UTC.';
  const check = 'Export includes the end date';
  const rule = {id: 'csv-range', title: 'CSV range check', tasks: [task],
    applies: 'Before Git handoff', pass: 'The check passes for the current candidate.',
    evidence: 'Saved result with candidate ID', decider: 'Workspace owner', onFail: 'Verify or fix the candidate at Quality.'};
  const roadmap = {id: 'R1', version: 'R1', group: 'reports', label: 'CSV date-range roadmap', status: 'Accepted',
    kind: 'positive', note: 'Filter CSV export by an inclusive UTC calendar range.',
    fields: {Scope: 'CSV date-range filtering', Excluded: 'CSV columns and date policy changes'},
    nodes: [{id: task, name: 'CSV date-range export', summary: 'Apply the approved date filter.', owner: 'Delivery',
      state: 'In-progress', priority: 'Normal', checks: [criterion], dependencies: []}],
    gates: {approve: [{...rule, title: 'Approve the exact plan', applies: 'Before implementation', pass: 'Owner approves P1'}],
      quality: [rule]},
    decision: 'Accepted · Workspace owner', review: {outcome: criterion, decisions: []}};
  const plan = {id: 'P1', version: 'P1', group: task, task, label: 'CSV date filter plan', status: 'Approved',
    kind: 'positive', governingRoadmap: roadmap.id, roadmapVersion: roadmap.version, nodes: [],
    fields: {Scope: path, 'Git endpoint': 'Local commit', 'Expected test targets': check}, approval: 'Workspace owner · P1',
    body: '## Scope\n\nKeep both boundary days inclusive in UTC.\n\n## Verification\n\n' + check + '.',
    designArtifact: {path: 'D1', sha256: 'practice-design'}, testCases: [{name: check, status: 'Planned', detail: criterion}]};
  const component = {id: 'filter', name: 'CSV filter', summary: 'Selects report rows by UTC date.', checks: [check], details: {}};
  const emptyTrack = {nodes: [], edges: [], fields: {}, designDecisions: []};
  const design = {id: 'D1', version: 'D1', group: task, task, label: 'CSV filter design', status: 'Decision recorded',
    kind: 'neutral', note: 'Use midnight after the last included date as the exclusive upper bound.',
    governingRoadmap: roadmap.id, artifact: 'D1 · practice-design', untracedCriteria: [],
    frontend: emptyTrack, backend: emptyTrack,
    system: {...emptyTrack, nodes: [component], flows: [], fields: {'CSV filter': criterion}},
    traceability: [{criterion, node: component.id, check, qualityRule: rule.id, testCases: ['CSV-END-DATE']}]};
  const candidates = [
    {version: 'C2', field: 'endOfRange', sha256: 'b'.repeat(64), verification: 'C2 needs fresh Quality checks.',
      status: 'Saved candidate', qualityStatus: 'Stale evidence', testStatus: 'Stale'},
    {version: 'C1', field: 'exclusiveEnd', sha256: 'a'.repeat(64), verification: 'Checks passed for C1.',
      status: 'Passed', qualityStatus: 'Checks verified', testStatus: 'Passed'},
  ];
  const architecture = candidates.map(({version, field, sha256, verification, status, qualityStatus, testStatus}) => ({
    id: version, version, group: task, task, plan: plan.version, label: 'CSV filter candidate ' + version,
    status, kind: status === 'Passed' ? 'positive' : 'attention', note: 'Synthetic snapshot of ' + path,
    governingRoadmap: roadmap.id, governingPlan: plan.id, governingDesign: design.id, planScope: [path],
    approval: plan.approval, base: 'B1', qualityCandidate: version,
    source: 'Candidate ' + version + ' · Practice baseline B1', artifact: 'Synthetic snapshot ' + version,
    qualityStatus, entryPoints: ['filter'], changes: [{path, status: 'Modified'}],
    nodes: [{...component, checks: [criterion], relationships: [], designNodes: [component.id]},
      {id: 'filter-file', name: 'CSV date predicate', path, component: 'filter', relationships: [],
        summary: 'Uses ' + field + ' as the upper bound.', state: 'Modified', checks: [check],
        designNodes: [component.id], designNodesInherited: true, fileProof: {sha256, mode: '100644'}}],
    fields: {Verification: verification, 'Upper bound': field, Files: path + ' · Modified'},
    testCases: [{name: check, status: testStatus, detail: 'Recorded result applies to C1.'}],
  }));
  const patch = [
    '@@ -1 +1 @@',
    '-return row.timestamp < exclusiveEnd;',
    '+return row.timestamp < endOfRange;',
  ].join('\n');
  return {practice: true, roadmap: [roadmap], plan: [plan], design: [design], architecture, infrastructure: [],
    currentTask: {id: task, revision: roadmap.id, plan: plan.id, architecture: 'C2', candidate: 'C2',
      stage: 'quality', status: 'blocked', owner: 'Delivery', blocker: 'The saved Quality result belongs to C1.'},
    governingRoadmap: roadmap.id, closedTasks: [], warnings: [],
    changes: {files: [{path, unstaged: 'Modified', sections: [{kind: 'unstaged', patch}]}]}};
}

async function main() {
  if (process.argv.length !== 2) throw new Error('Usage: node quality-practice.mjs');
  const [markup, style, script] = await Promise.all(['html', 'css', 'js'].map(extension =>
    readFile(new URL('../assets/quality-practice.' + extension, import.meta.url), 'utf8')));
  const renderPage = await loadReviewPage({practice: {markup, style, script}});
  const evidence = practiceEvidence();
  let presentation;
  try { presentation = await prepareReviewLayouts(undefined, evidence); }
  finally { await closeLayoutWorker(); }
  const html = renderPage(evidence, presentation);
  const directory = await mkdtemp(join(tmpdir(), 'overdrive-quality-practice-'));
  const path = join(directory, 'index.html');
  try {
    await writeFile(path, html, {encoding: 'utf8', flag: 'wx'});
  } catch (error) {
    await rm(directory, {recursive: true, force: true});
    throw error;
  }
  const href = pathToFileURL(path);
  href.hash = 'architecture?revision=C1&inspector=gates';
  console.log(JSON.stringify({path, href: href.href}));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
