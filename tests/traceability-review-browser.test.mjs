import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { capture, GIT_INVENTORY_FORMAT, proof, reviewedTermsDigest } from '../skills/overdrive/scripts/evidence.mjs';

const playwrightPath = process.env.OVERDRIVE_PLAYWRIGHT_PATH;
const packageRoot = new URL('../skills/overdrive/', import.meta.url);

test('the delivery trace keeps requirements and delivery evidence on the selected revision', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-trace-browser-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const run = (file, ...args) =>
    execFileSync(process.execPath, [fileURLToPath(new URL(file, packageRoot)), ...args], {cwd}).toString();
  const write = (path, body) => {
    const destination = join(cwd, path);
    mkdirSync(dirname(destination), {recursive: true});
    writeFileSync(destination, typeof body === 'string' ? body : JSON.stringify(body));
  };
  execFileSync('git', ['init', '-q', '--template='], {cwd});
  const task = 'CSV-EXPORT';
  const criterion = 'Export only rows in the inclusive UTC date range';
  const approve = {title: 'Review plan', applies: task, pass: 'Review approved',
    evidence: 'Plan decision', decider: 'Reviewer', onFail: 'Revise'};
  const quality = {...approve, id: 'csv-checks', tasks: [task], enforceAt: 'implementation-exit',
    testTargets: {cases: 'all'}};
  const roadmapArtifact = version => '.hamon/delivery/roadmaps/reports/' + version + '/index.html';
  function saveRoadmap(version, acceptance) {
    const source = version + '.md';
    const model = {title: 'Reports', version, summary: 'Update exports', state: 'proposed',
      scope: {in: ['CSV date filters'], out: ['CSV schema changes']}, decisions: [],
      git: {endpoint: 'Local worktree', state: 'proposed'}, gates: {approve: [approve], quality: [quality]},
      tasks: [{id: task, title: 'CSV export', summary: 'Filter rows', status: 'ready', owner: 'Delivery',
        priority: 'Normal', dependencies: [], acceptance: [acceptance, 'Keep the existing ordered columns']}]};
    write(source, ['# Reports', '```overdrive-roadmap', JSON.stringify(model), '```'].join('\n'));
    const sourceProof = proof(cwd, source);
    write('roadmap-input.json', {sourceProof});
    run('../overdrive-review/scripts/build-roadmap.mjs', 'roadmap-input.json', roadmapArtifact(version));
    return sourceProof;
  }
  const source = saveRoadmap('R1', criterion);
  saveRoadmap('R2', 'Export rows using the report time zone');
  const artifact = proof(cwd, roadmapArtifact('R1'));
  const approval = {by: 'Reviewer', reference: 'Roadmap review', sha256: source.sha256, artifactSha256: artifact.sha256};
  write('acceptance.json', approval);
  run('scripts/workflow.mjs', 'roadmap-accept', artifact.path, 'acceptance.json');

  const component = {id: 'report-api', name: 'Report API', summary: 'Normalizes date filters', checks: ['Validate UTC range']};
  write('design.md', '# Export design');
  const design = {title: 'Date range design', summary: 'Share selection logic', roadmapArtifact: artifact.path,
    sourceProof: proof(cwd, 'design.md'), system: {nodes: [component]}, traceability: [{criterion, node: component.id,
      check: component.checks[0], qualityRule: quality.id, testCases: ['CSV-DATE-RANGE']}],
    architectureDecisions: [{id: 'ADR-CSV-1', title: 'Share selection logic', owner: 'Delivery',
      context: 'Apply the approved inclusive UTC range.', choice: 'Normalize the range once.',
      rationale: 'Keep both paths on the same UTC dates.', tradeoff: 'Both paths share the filter contract.',
      components: [component.id], verification: [{node: component.id, check: component.checks[0]}]}]};
  write('design.json', design);
  run('scripts/design-evidence.mjs', 'record', task, 'D1', 'design.json');
  write('design.json', {...design, title: 'Unbound design'});
  run('scripts/design-evidence.mjs', 'record', task, 'D2', 'design.json');
  const designPath = '.hamon/evidence/design-review/' + task + '/D1.json';
  const scope = ['src/export.js'];
  write(scope[0], 'export const useDates = false;\n');
  write('plan.md', '# Plan P1\n\nUse the UTC range.');
  const planSource = proof(cwd, 'plan.md');
  const workflow = '.hamon/evidence/workflow/CSV-P1.json';
  const record = {schemaVersion: 3, task, roadmap: {id: 'R1', source, artifact, approval},
    inventory: capture(cwd, scope, undefined, GIT_INVENTORY_FORMAT),
    plan: {id: 'P1', source: planSource, scope, endpoint: 'local worktree', design: {artifact: proof(cwd, designPath)},
      approval: {by: 'Reviewer', reference: 'Plan review', sha256: planSource.sha256, roadmapSha256: source.sha256}},
    quality: {checks: [quality.id], verifiers: {[quality.id]: {command: 'node --test'}},
      testTargets: {[quality.id]: {cases: {ids: ['CSV-DATE-RANGE'], minimumPassed: 1}}},
      testPaths: [], productionPaths: [], nonCodePaths: scope}};
  write(workflow, record);
  record.plan.approval.termsSha256 = reviewedTermsDigest(cwd, record);
  write(workflow, record);
  const draft = '.hamon/evidence/workflow/CSV-P2.json';
  write(draft, {...record, plan: {id: 'P2', source: planSource, scope, endpoint: 'local worktree'}});
  const map = {task, plan: 'P1', workflow, title: 'CSV Blueprint', summary: 'Map the exporter',
    nodes: [{id: 'exporter', kind: 'component', title: 'Exporter', summary: 'Filters rows', designNodes: [component.id]},
      {id: 'code', kind: 'file', title: 'CSV implementation', summary: 'Writes CSV', path: scope[0], component: 'exporter'}],
    edges: [], entryPoints: ['code'], coverage: []};
  write('map.json', map);
  run('../overdrive-review/scripts/build-architecture.mjs', '--implementation', 'map.json');
  write('state.json', {format_version: '1.0', values: {root_module: {resources: [{address: 'fixture_bucket.reports'}]}}});
  run('scripts/infrastructure-evidence.mjs', '--stack', 'reports', '--revision', 'I0', '--state', 'state.json',
    '--workflow', workflow);
  write(scope[0], 'export const useDates = true;\n');
  write('candidate-map.json', {...map, title: 'CSV candidate', changes: [{path: scope[0], status: 'modified'}]});
  run('../overdrive-review/scripts/build-architecture.mjs', 'candidate-map.json',
    '.hamon/evidence/architecture-review/' + task + '/C1/index.html');
  run('scripts/infrastructure-evidence.mjs', '--stack', 'reports', '--revision', 'I1', '--state', 'state.json',
    '--workflow', workflow);
  run('scripts/infrastructure-evidence.mjs', '--stack', 'other-reports', '--revision', 'I2', '--state', 'state.json');

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 390, height: 850}});
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const url = pathToFileURL(join(cwd, '.hamon/review/index.html')).href;
  await page.goto(url);
  if(!await page.getByRole('button',{name: 'Delivery Traceability', exact: true}).isVisible())await page.getByRole('button',{name:'Delivery',exact:true}).click();
  await page.getByRole('button', {name: 'Delivery Traceability', exact: true}).click();
  const trace = page.getByRole('region', {name: 'Delivery trace'});
  await trace.getByLabel('Plan revision').selectOption(workflow);
  assert.deepEqual(await trace.locator('h2').allTextContents(), [
    'Requirements & scopes', 'Roadmap', 'Plan', 'Design', 'Codebase & infrastructure',
  ]);
  assert.match(await trace.innerText(), /inclusive UTC date range.*CSV date filters.*CSV schema changes/s);
  assert.match(await trace.innerText(), /P1.*Approved.*src\/export.js.*D1.*Validate UTC range.*CSV-DATE-RANGE/s);
  assert.match(await trace.innerText(), /Keep the existing ordered columns.*No saved Design trace/s);
  assert.match(await trace.innerText(), /CSV Blueprint.*CSV implementation.*reports.*I1/s);
  assert.match(await trace.innerText(), /I1.*Matches a saved code candidate/s);
  assert.match(await trace.innerText(), /I0.*Separate candidate under this plan/s);
  assert.doesNotMatch(await trace.innerText(), /Unbound design|other-reports|\bI2\b/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);

  const selected = page.url();
  await page.goto(url + '#design?revision=' + encodeURIComponent(designPath) + '&inspector=decisions');
  assert.match(await page.locator('[data-part="inspector"]').innerText(), /ADR-CSV-1.*Plan approved.*Normalize the range once/s);
  await page.goto(selected);
  await trace.getByRole('button', {name: /^Open infrastructure revision.*\(I1\)$/}).click();
  await page.locator('[data-part="snapshot-heading"]').getByText('I1', {exact: true}).waitFor();
  await page.goto(selected);
  await trace.getByRole('button', {name: /^Open code card for CSV implementation.*\(C1\)$/}).click();
  assert.match(await page.locator('[data-part="inspector"]').innerText(), /CSV implementation.*D1.*Report API/s);
  assert.match(await page.locator('[data-part="inspector"]').innerText(), /Architecture constraints.*ADR-CSV-1.*Normalize the range once/s);
  await page.getByRole('button', {name: 'Open delivery trace', exact: true}).click();
  assert.equal(await trace.getByLabel('Plan revision').inputValue(), workflow);
  await page.setViewportSize({width: 1440, height: 900});
  const endpoints = trace.locator('.ov-trace-endpoints > section');
  assert.equal((await endpoints.nth(0).boundingBox()).y, (await endpoints.nth(1).boundingBox()).y);

  await trace.getByLabel('Plan revision').selectOption(draft);
  assert.match(await trace.innerText(), /P2.*Draft.*No Design revision is bound.*No code map bound.*No infrastructure revision bound/s);
  await trace.getByLabel('Roadmap revision').selectOption(roadmapArtifact('R2'));
  assert.match(await trace.innerText(), /report time zone.*R2.*Draft.*No plan bound/s);
  assert.doesNotMatch(await trace.innerText(), /inclusive UTC date range|CSV implementation/);

  write('design.md', 'Changed after approval');
  run('scripts/workspace-review.mjs');
  await page.goto(selected);
  await page.reload();
  assert.match(await trace.innerText(), /Approval unverified.*Design link could not be verified/s);
  assert.equal(await trace.getByRole('button', {name: /^Open code card/}).count(), 0);
  assert.deepEqual(errors, []);
});
