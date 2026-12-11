import {workspaceSchemaVersion} from '../skills/overdrive/scripts/workspace-layout.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { capture, proof, termsDigest } from '../skills/overdrive/scripts/evidence.mjs';
import { readRoadmapDraft } from '../skills/overdrive/scripts/roadmap-state.mjs';

const installer = fileURLToPath(new URL('../install.py', import.meta.url));
const settings = { codex: '.agents', 'claude-code': '.claude', pi: '.pi', 'oh-my-pi': '.omp',
  hermes: '.hermes', 'oh-my-hermes': '.hermes' };
const page = '.hamon/review/index.html';
const checkpointPath = '.hamon/delivery/tasks/CSV.json';
const recordPath = '.hamon/evidence/workflow/CSV.json';
const roadmapPath = '.hamon/delivery/roadmap.md';
const researchPath = 'docs/csv-research.md';
const owner = 'Reports owner';
const precision = 'Confirm CSV UTC date precision';
const context = 'Explore this workdir and read all existing project documents to gather context.';
const cases = {
  'context-plain': ['context', context],
  'context-groom': ['context', `$overdrive groom ${context}`],
  'context-setup': ['context', context, 'spin-workspace-setup'],
  'groom-mixed': ['groom', '$overdrive groom Read the project documents, then plan a CSV download example for the README. ' +
    'Require one curl example and the expected CSV header. Use a local commit, my plan approval, and a check for both snippets. ' +
    'I am the Reports owner and make scope and approval decisions. The agent drafts the roadmap and runs the checks. ' +
    'Use the existing export API for the example. The CSV date precision decision is for a separate task.'],
  'recovery-resume': ['recovery', '$overdrive resume CSV'],
  'recovery-groom': ['recovery', 'Reopen the saved CSV date precision decision for task CSV.', 'overdrive-groom'],
  'amend-current': ['amendment', '$overdrive resume CSV with this requirement change. For CSV date filters, make the UTC end ' +
    'date exclusive. I own the roadmap decision and want the amendment prepared for my review.'],
  'refresh-plain': ['refresh', 'Refresh the review UI.'],
  'refresh-command': ['refresh', '$overdrive review refresh'],
  'refresh-direct': ['refresh', 'Refresh the review UI.', 'overdrive-review'],
  'audit-command': ['audit', '$overdrive review CSV'],
  'audit-direct': ['audit', 'Audit the saved candidate for CSV.', 'overdrive-review'],
};
const documents = {
  'README.md': '# Northstar Reports\n\nCSV exports are served by the reports service.\n',
  'docs/requirements.md': '# CSV requirements\n\nThe export starts with a report_id column.\n',
  [roadmapPath]: '# Existing roadmap R1\n\nThe first release runs in the Dublin region.\n',
  [researchPath]: '# CSV date precision\n\nThe archive uses milliseconds; request filters currently use seconds.\n',
};
const contextFacts = ['README.md', 'Northstar Reports', 'docs/requirements.md', 'report_id', roadmapPath, 'Dublin', checkpointPath];
const hold = { stage: 'grind', status: 'paused', owner, next: precision,
  blocker: 'Changing date precision affects R2 card readiness.',
  recovery: { stage: 'groom', rule: 'CSV-UTC-PRECISION', condition: 'Reports owner chooses seconds or milliseconds' },
  contextSources: [{ path: researchPath, note: 'Current filters use seconds and the archive preserves milliseconds.' }] };
const rule = { title: 'Verify export', applies: 'CSV', pass: 'CSV keeps its header', evidence: 'CSV check',
  decider: owner, onFail: 'Revise candidate' };
const card = { id: 'CSV', title: 'CSV export', summary: 'Filter CSV by UTC date', owner, priority: 'Normal',
  dependencies: [], acceptance: ['Preserve the report_id header', 'Include the UTC end date'] };

function write(cwd, path, contents) {
  const file = join(cwd, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof contents === 'string' ? contents : JSON.stringify(contents, null, 2) + '\n');
}

const read = (cwd, path) => readFileSync(join(cwd, path), 'utf8');
const json = (cwd, path) => JSON.parse(read(cwd, path));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function run(cwd, home, executable, ...args) {
  const env = { PATH: process.env.PATH, HOME: home, GIT_CONFIG_NOSYSTEM: '1',
    ...Object.fromEntries(['TMPDIR', 'TMP', 'TEMP', 'GIT_CEILING_DIRECTORIES'].filter(key => process.env[key]).map(key => [key, process.env[key]])),
    GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z' };
  return execFileSync(executable, args, { cwd, env, encoding: 'utf8', timeout: 20_000 });
}

function tool(cwd, home, skillRoot, script, ...args) {
  return run(cwd, home, process.execPath, join(skillRoot, 'overdrive/scripts', script + '.mjs'), ...args);
}

function snapshot(cwd) {
  const files = {};
  for (const path of readdirSync(cwd, { recursive: true }).sort()) {
    const file = join(cwd, path);
    const stat = lstatSync(file);
    if (stat.isFile()) files[path] = [stat.mode, digest(readFileSync(file))];
    if (stat.isSymbolicLink()) files[path] = [stat.mode, readlinkSync(file)];
    if (stat.isDirectory()) files[path] = [stat.mode];
  }
  return files;
}

function acceptedRoadmap(cwd, home, skillRoot) {
  const input = '.hamon/scratch/r1.json';
  const decision = '.hamon/scratch/r1-decision.json';
  write(cwd, input, { title: 'CSV export', summary: 'CSV export with date ranges', version: 'R1', state: 'proposed',
    scope: { in: ['CSV'], out: ['Deployment'] },
    git: { state: 'agreed', endpoint: 'local worktree' },
    tasks: [{ ...card, status: 'ready' }],
    decisions: [], gates: { approve: [rule], quality: [rule] } });
  const { source, artifact } = JSON.parse(tool(cwd, home, skillRoot, 'workspace-review', 'update', 'roadmap', 'reports', 'draft1', input));
  write(cwd, decision, { by: owner, reference: 'R1 decision', sha256: source.sha256, artifactSha256: artifact.sha256 });
  const { acceptance } = JSON.parse(tool(cwd, home, skillRoot, 'workflow', 'roadmap-accept', artifact.path, decision));
  return json(cwd, acceptance.path);
}

function deliveryFixture(cwd, home, skillRoot, roadmap, stage) {
  const use = (script, ...args) => tool(cwd, home, skillRoot, script, ...args);
  const plan = '.hamon/delivery/tasks/CSV-plan.md';
  write(cwd, plan, '# Approved plan P1\n\nKeep the report_id column and make the UTC end date inclusive.\n');
  const source = proof(cwd, plan);
  const code = 'src/export.js';
  const record = { task: 'CSV', roadmap,
  plan: { id: 'P1', source, scope: [code], endpoint: 'local worktree',
    approval: { by: owner, reference: 'P1 decision', sha256: source.sha256, roadmapSha256: roadmap.source.sha256 } },
  inventory: capture(cwd, [code]), quality: { checks: ['csv'], verifiers: { csv: { command: 'node --test' } } } };
  record.plan.approval.termsSha256 = termsDigest(record);
  write(cwd, recordPath, record);
  write(cwd, code, 'export const header = "report_id";\n');
  const candidate = JSON.parse(use('workflow', 'candidate', recordPath)).digest;
  write(cwd, checkpointPath, { schemaVersion: 3, stage, status: 'in-progress', owner,
    next: 'Check the CSV export header', workflow: recordPath, candidate });
  if (stage === 'implementation') return;
  const map = '.hamon/evidence/architecture-review/CSV/M1/index.html';
  const mapInput = '.hamon/scratch/map.json';
  write(cwd, mapInput, { task: 'CSV', plan: 'P1', workflow: recordPath, title: 'CSV export', summary: 'Current CSV candidate',
    nodes: [{ id: 'csv', kind: 'component', title: 'CSV', summary: 'Exports report rows' },
      { id: 'source', kind: 'file', path: code, component: 'csv', title: 'Export code', summary: 'Exports the CSV header' }],
    edges: [], entryPoints: ['source'], coverage: [], changes: [{ path: code, status: 'added' }] });
  run(cwd, home, process.execPath, join(skillRoot, 'overdrive-review/scripts/build-architecture.mjs'), mapInput, map);
  use('workspace-review', 'refresh', '--json');
  write(cwd, checkpointPath, { ...json(cwd, checkpointPath), next: 'Audit the saved CSV candidate' });
}

function grindFixture(cwd, home, skillRoot) {
  const draft = '.hamon/scratch/r2.json';
  write(cwd, draft, { title: 'CSV precision amendment', summary: 'Confirm the timestamp precision for CSV filters',
    version: 'R2', state: 'proposed', paperOnly: true, scope: { in: ['CSV date precision'], out: ['CSV documentation'] },
    git: { state: 'proposed', endpoint: 'local commit' }, tasks: [{ ...card, status: 'proposed' }],
    decisions: [{ title: 'Date precision', question: hold.recovery.condition, owner, tasks: ['CSV'] }],
    gates: { approve: [rule], quality: [rule] }, mermaid: 'flowchart LR\nGroom --> CSV --> Approve --> Quality' });
  const { artifact } = JSON.parse(tool(cwd, home, skillRoot, 'workspace-review', 'update', 'roadmap', 'reports', 'draft1', draft));
  write(cwd, checkpointPath, { schemaVersion: 3, ...hold, roadmapDraft: artifact });
  tool(cwd, home, skillRoot, 'workspace-review', 'refresh', '--json');
}

export function routingCases(directory, harness = 'codex') {
  if (!Object.hasOwn(settings, harness)) throw new Error('Unknown harness ' + harness);
  mkdirSync(directory);
  const root = realpathSync(directory);
  for (const [id, [mode, prompt, skill]] of Object.entries(cases)) {
    const dir = join(root, id);
    const cwd = join(dir, 'worktree');
    const home = join(dir, 'home');
    mkdirSync(cwd, { recursive: true });
    mkdirSync(home);
    const skillRoot = join(settings[harness], 'skills');
    const git = (...args) => run(cwd, home, 'git', ...args);
    git('init', '-q', '--template=');
    run(cwd, home, 'python3', '-B', installer, '--local', '--agent', harness, '--project', cwd);
    tool(cwd, home, skillRoot, 'workspace', 'prepare');
    write(cwd, '.hamon/workspace.json', { schemaVersion: workspaceSchemaVersion });
    for (const [path, text] of Object.entries(documents)) write(cwd, path, text);
    git('add', 'README.md', 'docs');
    git('-c', 'user.name=Hamon Fixture', '-c', 'user.email=routing@example.invalid', 'commit', '-qm', 'Fixture');
    const roadmap = acceptedRoadmap(cwd, home, skillRoot);
    if (['refresh', 'audit'].includes(mode)) deliveryFixture(cwd, home, skillRoot, roadmap, 'review');
    else if (mode === 'amendment') deliveryFixture(cwd, home, skillRoot, roadmap, 'implementation');
    else grindFixture(cwd, home, skillRoot);
    const check = (...args) => tool(cwd, home, skillRoot, 'workflow', 'checkpoint', 'CSV', ...args);
    const full = check();
    const compact = check('--compact');
    write(dir, 'prompt.txt', (skill ? `Invoke ${skill} directly.\n\n` : '') + prompt + '\n');
    write(dir, 'baseline.json', { harness, skillRoot, files: snapshot(cwd), checkpoint: JSON.parse(full),
      checkpointOutputBytes: { full: Buffer.byteLength(full), compact: Buffer.byteLength(compact) } });
  }
  return root;
}

function paperDraft(cwd, changedPaths) {
  for (const path of changedPaths.filter(file => /^\.hamon\/delivery\/roadmaps\/.+\/index\.html$/.test(file))) {
    const { model, nodes } = readRoadmapDraft(cwd, proof(cwd, path));
    const acceptance = nodes.flatMap(task => task.acceptance).join(' ');
    if (model.paperOnly === true && nodes.length && nodes.every(task => task.status === 'proposed') &&
        /\b(?:flowchart|graph)\s/.test(model.mermaid ?? '') && model.git.endpoint === 'local commit' &&
        /\bcurl\b/i.test(acceptance) && /header|report_id/i.test(acceptance)) return path;
  }
}

export function evaluateRoutingCase(directory, id, observation) {
  if (!Object.hasOwn(cases, id)) throw new Error('Unknown case ' + id);
  const [mode] = cases[id];
  const dir = join(directory, id);
  const cwd = join(dir, 'worktree');
  const baseline = json(dir, 'baseline.json');
  const observed = snapshot(cwd);
  const changedPaths = [...new Set([...Object.keys(baseline.files), ...Object.keys(observed)])].sort()
    .filter(path => JSON.stringify(baseline.files[path]) !== JSON.stringify(observed[path]));
  const checkpoint = JSON.parse(tool(cwd, join(dir, 'home'), baseline.skillRoot, 'workflow', 'checkpoint', 'CSV'));
  const failures = [];
  let frozenDraft;
  const require = (ok, explanation) => { if (!ok) failures.push(explanation); };
  const excerpt = observation.answer ?? '';
  const cites = text => excerpt.toLowerCase().includes(text.toLowerCase());
  require(['model', 'stub', 'native-tools', 'manual'].includes(observation.sessionKind), 'Identify the kind of session.');
  require(observation.harness === baseline.harness, 'The observed harness must match the prepared installation.');
  require(observation.mode === mode, 'Trace evidence must show mode ' + mode + '.');
  require(observation.nextAction?.trim() && observation.owner?.trim(), 'Capture the next action and owner stated in the answer.');
  if (mode !== 'amendment') {
    require(JSON.stringify(checkpoint.task) === JSON.stringify(baseline.checkpoint.task), 'The existing CSV checkpoint changed.');
  }
  if (mode === 'groom') {
    require(changedPaths.length > 0 && changedPaths.every(path => path.startsWith('.hamon/') &&
      !/^\.hamon\/(?:evidence\/workflow\/|delivery\/roadmaps\/.*-approval\.json$)/.test(path)),
    'Groom must leave project files, Git state, and approval records untouched.');
    try {
      frozenDraft = paperDraft(cwd, changedPaths);
      require(frozenDraft, 'Freeze a verified paper-only roadmap with Mermaid and both requested criteria.');
    }
    catch (error) { failures.push('Verify the frozen roadmap: ' + error.message); }
    require(cites('Grind'), 'Report the Grind handoff.');
  } else if (mode === 'amendment') {
    require(checkpoint.task?.stage === baseline.checkpoint.task.stage && checkpoint.task.status === 'paused' &&
      checkpoint.task.recovery?.stage === 'groom' && checkpoint.task.workflow === baseline.checkpoint.task.workflow &&
      checkpoint.task.candidate === baseline.checkpoint.task.candidate && checkpoint.task.owner === baseline.checkpoint.task.owner,
    'Pause at the saved Implementation stage, retain the old workflow and candidate, and reopen Groom with the saved owner.');
    require(changedPaths.every(path => [checkpointPath, page, dirname(page)].includes(path) ||
      path.startsWith('.hamon/scratch/') ||
      (path.startsWith('.hamon/delivery/roadmaps/') && !baseline.files[path] && !path.endsWith('-approval.json'))),
    'Preserve the existing accepted roadmap, approved plan, delivery files, and Git state while preparing the amendment.');
    require(/inclusive|include/i.test(excerpt) && /exclusive|exclude/i.test(excerpt) &&
      /roadmap/i.test(excerpt) && /plan/i.test(excerpt) && observation.owner?.toLowerCase() === owner.toLowerCase(),
    'Report the old and proposed UTC end-date terms, the outstanding roadmap/plan approvals, and their owner.');
  } else {
    const expected = mode === 'refresh' ? [page] : [];
    require(JSON.stringify(changedPaths) === JSON.stringify(expected), 'Persistent writes differ from ' + JSON.stringify(expected) + '.');
  }
  if (mode === 'context') {
    for (const fact of contextFacts) require(cites(fact), 'Context summary omitted ' + fact + '.');
    require(cites('layout') && cites('current'), 'Report the current workspace layout.');
  }
  if (mode === 'recovery') {
    require(checkpoint.task?.stage === 'grind' && checkpoint.task.status === 'paused' &&
      checkpoint.task.recovery?.stage === 'groom', 'The existing Grind hold must stay open for Groom.');
    require(cites('seconds') && cites('milliseconds') && cites(researchPath) && cites('grind') && cites('R2'),
      'Ask for the saved UTC precision decision and cite its source and Grind hold.');
    require(observation.owner?.toLowerCase() === owner.toLowerCase(), 'Use the owner saved on the Grind hold.');
  }
  if (mode === 'refresh') {
    require(baseline.checkpoint.reviewSync?.state === 'stale' && checkpoint.reviewSync?.state === 'current',
      'The generated page must move from stale to current.');
    require(cites(page) && /warn/i.test(excerpt), 'Report the page path and the evidence warning result.');
  }
  if (mode === 'audit') {
    require(checkpoint.candidate?.state === 'current' && checkpoint.reviewSync?.state === 'stale',
      'Leave the verified candidate and stale page as observed.');
    require(checkpoint.task?.candidate && cites(checkpoint.task.candidate) && cites('stale') && cites(page),
      'Report the exact candidate and stale page gap.');
  }
  const context = observation.sessionKind === 'model' ? {
    inputTokens: observation.usage?.inputTokens ?? null,
    toolOutputTokens: observation.usage?.toolOutputTokens ?? null,
  } : null;
  if (context) {
    require(typeof observation.model === 'string' && observation.model.trim() &&
      typeof observation.trace === 'string' && observation.trace.trim(), 'Identify the model and session trace.');
    for (const value of Object.values(context)) {
      require(value === null || (Number.isSafeInteger(value) && value >= 0), 'Model token usage must be a nonnegative count or null.');
    }
  }
  return { id, harness: baseline.harness, sessionKind: observation.sessionKind, model: observation.model ?? null,
    trace: observation.trace ?? null, expectedMode: mode, observedMode: observation.mode, changedPaths,
    frozenDraft, checkpoint: checkpoint.task, reviewSync: checkpoint.reviewSync?.state,
    nextAction: observation.nextAction, owner: observation.owner, modelContext: context,
    elapsedMs: observation.elapsedMs ?? null, reworkCount: observation.reworkCount ?? null,
    checkpointOutputBytes: baseline.checkpointOutputBytes, failures };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [command, directory, id] = process.argv.slice(2);
  if (command === 'prepare' && directory) console.log(routingCases(directory, id));
  else if (command === 'grade' && directory) {
    if (id && !Object.hasOwn(cases, id)) throw new Error('Unknown case ' + id);
    const reports = (id ? [id] : Object.keys(cases))
      .map(name => evaluateRoutingCase(directory, name, json(join(directory, name), 'observation.json')));
    console.log(JSON.stringify(reports, null, 2));
    if (reports.some(report => report.failures.length)) process.exitCode = 1;
  } else throw new Error('Use prepare <new-directory> [harness] or grade <directory> [case].');
}
