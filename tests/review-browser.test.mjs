import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { capture, GIT_INVENTORY_FORMAT, proof, reviewedTermsDigest } from '../skills/overdrive/scripts/evidence.mjs';

const packageRoot = new URL('../skills/overdrive/', import.meta.url);
const playwrightPath = process.env.OVERDRIVE_PLAYWRIGHT_PATH;

function reviewFixture(t, taskCount = 1, qualityRule = undefined) {
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-browser-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const write = (path, data) => {
    const destination = join(cwd, path);
    mkdirSync(dirname(destination), {recursive: true});
    writeFileSync(destination, typeof data === 'string' ? data : JSON.stringify(data));
  };
  const run = (file, ...args) => execFileSync(process.execPath, [fileURLToPath(new URL(file, packageRoot)), ...args], {cwd});
  const head = '.hamon/delivery/roadmaps/reports';
  for (const [version, summary] of [['R1', 'Export all rows'], ['R2', 'Export filtered rows']]) {
    const source = version + '.md';
    write(source, summary);
    const rule = {title: 'Check the export criteria', applies: 'Export work', pass: 'Criteria met',
      evidence: 'Test result', decider: 'Reviewer', onFail: 'Revise the proposal'};
    const tasks = Array.from({length: taskCount}, (_, index) => ({
      id: index ? 'EXPORT-' + (index + 1) : 'EXPORT',
      title: index ? 'Export report segment ' + (index + 1) : 'CSV export',
      summary, status: 'ready', owner: 'Delivery', priority: 'normal',
      dependencies: index ? [index === 1 ? 'EXPORT' : 'EXPORT-' + index] : [], acceptance: [summary],
    }));
    write('roadmap.json', {title: 'Reports', version, summary, source, sourceProof: proof(cwd, source),
      scope: {in: ['Export'], out: []}, state: 'proposed', git: {endpoint: 'Local commit', state: 'proposed'},
      gates: {approve: [rule], quality: [qualityRule ?? rule]}, decisions: [], tasks});
    run('../overdrive-review/scripts/build-roadmap.mjs', 'roadmap.json', `${head}/${version}/index.html`);
  }
  return {cwd, url: pathToFileURL(join(cwd, '.hamon/review/index.html')).href, write, run};
}

test('the generated review preserves usable history, theme, and IaC across reloads', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {url, write, run} = reviewFixture(t);
  write('plan.json', {format_version: '1.2', resource_changes: [{address: 'fixture_bucket.reports',
    change: {actions: ['create'], after: {secret: 'private fixture value'}, after_sensitive: {secret: true}}}]});
  run('scripts/infrastructure-evidence.mjs', '--stack', 'reports', '--revision', 'I1', '--plan', 'plan.json');
  write('ast.json', {resources: [{address: 'fixture_bucket.reports'},
    {address: 'fixture_policy.read', dependencies: ['fixture_bucket.reports']}]});
  write('plan.json', {format_version: '1.2', resource_changes: [{address: 'fixture_bucket.reports',
    change: {actions: ['update'], before: {}, after: {enabled: true}}}]});
  run('scripts/infrastructure-evidence.mjs', '--stack', 'reports', '--revision', 'I2', '--plan', 'plan.json', '--ast', 'ast.json');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, colorScheme: 'light', viewport: {width: 360, height: 740}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const part = name => page.locator(`[data-part="${name}"]`);
  const theme = page.getByRole('button', {name: 'Theme', exact: true});
  const themes = page.getByRole('group', {name: 'Color theme'});
  const scheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  const color = () => page.locator('#overdrive-review').evaluate(node => getComputedStyle(node).backgroundColor);

  await page.goto(url);
  await theme.press('Enter');
  const system = themes.getByRole('radio', {name: 'System default'});
  assert.equal(await system.isChecked(), true);
  assert.equal(await themes.locator('input:focus').getAttribute('value'), 'system-default');
  await system.press('Escape');
  assert.equal(await themes.isVisible(), false);
  const light = await color();
  await page.emulateMedia({colorScheme: 'dark'});
  const dark = await color();
  assert.notEqual(dark, light);
  await theme.click();
  await themes.getByText('Light', {exact: true}).click();
  assert.equal(await themes.isVisible(), false);
  assert.equal(await theme.evaluate(node => node === document.activeElement), true);
  await page.reload();
  await theme.click();
  assert.equal(await themes.getByRole('radio', {name: 'Light'}).isChecked(), true);
  assert.equal(await scheme(), 'light');
  assert.equal(await color(), light);
  await themes.getByRole('radio', {name: 'Light'}).press('ArrowUp');
  assert.equal(await system.isChecked(), true);
  assert.equal(await color(), dark);
  await system.press('Enter');
  assert.equal(await themes.isVisible(), false);
  await theme.click();

  // On compact mobile navigation the open theme menu covers Delivery.
  // An unobscured outside action still dismisses the native popover.
  await page.getByRole('button', {name: 'Overview', exact: true}).click();
  assert.equal(await themes.isVisible(), false);
  if(!await page.getByRole('button', {name: 'Roadmap', exact: true}).isVisible())await page.getByRole('button',{name:'Delivery',exact:true}).click();
  await page.getByRole('button', {name: 'Roadmap', exact: true}).click();
  assert.equal(await themes.isVisible(), false);
  const wip = () => part('workspace').getByText('WIP', {exact: true}).isVisible();
  assert.equal(await wip(), true);
  await page.getByRole('button', {name: /^History.*Current revision/}).click();
  assert.equal(await part('history').getByRole('button', {name: /R2.*WIP/}).count(), 1);
  await part('history').getByRole('button', {name: /R1.*Draft/}).click();
  assert.equal(await wip(), false);
  await part('history').getByRole('button', {name: /R2.*Draft/}).click();
  await page.locator('[data-view="compare"]').click();
  const task = part('snapshot-body').locator('[data-node="EXPORT"][data-change="edited"]');
  await task.waitFor({state: 'visible'});
  assert.match(await task.innerText(), /Export filtered rows.*Edited/s);
  assert.equal(await page.getByRole('button', {name: 'Fit map'}).isEnabled(), true);
  await task.click();
  const comparison = page.getByRole('group', {name: 'Compared revisions'});
  assert.match(await comparison.innerText(), /Baseline.*R1.*Selected.*R2/s);
  const changedFields = part('inspector').getByRole('group', {name: 'Card changes'});
  await changedFields.getByText(/Changed fields/).click();
  assert.match(await changedFields.innerText(), /Summary.*Baseline.*Export all rows.*Selected.*Export filtered rows/s);
  await changedFields.getByText(/Changed fields/).click();
  await part('inspector').getByText('Previous details', {exact: true}).click();
  assert.match(await part('inspector').innerText(), /Export filtered rows.*Export all rows/s);
  await page.locator('[data-view="flows"]').click();
  assert.equal(await wip(), true);
  assert.equal(await part('flow-title').innerText(), 'CSV export');
  await page.locator('.ov-inspector button[data-inspector="gates"]').click();
  assert.match(await part('inspector').innerText(), /Check the export criteria/);

  if(!await page.getByRole('button', {name: 'Infrastructure', exact: true}).isVisible())await page.getByRole('button',{name:'Delivery',exact:true}).click();
  await page.getByRole('button', {name: 'Infrastructure', exact: true}).click();
  assert.equal(await wip(), true);
  await page.locator('.ov-graph.is-ready').waitFor();
  assert.match(await part('snapshot-body').innerText(), /fixture_bucket\.reports/);
  await page.locator('[data-view="compare"]').click();
  const addedResource = part('snapshot-body').locator('[data-node="fixture_policy.read"][data-change="added"]');
  await page.getByRole('button', {name: 'Fit map', exact: true}).click();
  await addedResource.click();
  assert.match(await comparison.innerText(), /Baseline.*I1.*Selected.*I2/s);
  assert.match(await changedFields.innerText(), /Added.*Only in the selected revision/s);
  assert.equal(await part('snapshot-body').locator('[data-node="fixture_bucket.reports"][data-change="edited"]').count(), 1);
  assert.equal(await part('snapshot-body').locator('.ov-map-edge[data-change="added"]').count(), 1);
  await page.goto(url + '#infrastructure?revision=' + encodeURIComponent('.hamon/evidence/infrastructure-review/reports/I1.json'));
  await page.reload();
  await page.locator('.ov-graph.is-ready').waitFor();
  assert.match(await part('snapshot-body').innerText(), /fixture_bucket\.reports/);
  assert.doesNotMatch(await page.content(), /private fixture value/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  await page.getByText('Load local sources', {exact: true}).click();
  await page.getByLabel('Stack and environment', {exact: true}).fill('reports');
  await page.getByLabel('IaC AST JSON', {exact: true}).setInputFiles({name: 'resources.json',
    mimeType: 'application/json', buffer: Buffer.from('{"resources":[{"address":"fixture_bucket.local"}]}')});
  await page.getByRole('button', {name: 'Load snapshot', exact: true}).click();
  await part('snapshot-heading').filter({hasText: /^LOCAL-1$/}).waitFor();
  assert.deepEqual(errors, []);
});

test('the overview keeps an incomplete plan and unknown Terraform checks visible', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {url, write, run} = reviewFixture(t);
  write('plan.json', {format_version: '1.2', applyable: false, complete: false, resource_changes: [],
    checks: [{address: {to_display: 'check.report'}, status: 'unknown'}]});
  run('scripts/infrastructure-evidence.mjs', '--stack', 'reports', '--revision', 'I1', '--plan', 'plan.json');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true});
  await page.goto(url);
  const issues = page.locator('[data-part="open-items"]');
  await issues.getByRole('heading', {name: 'Plan incomplete'}).waitFor();
  await issues.getByRole('heading', {name: 'check.report'}).waitFor();
  const decisionsPage = issues.getByRole('region', {name: 'Decisions', exact: true});
  const issuesPage = issues.getByRole('region', {name: 'Issues', exact: true});
  assert.equal(await decisionsPage.getByText('No open decisions in the current snapshots.', {exact: true}).isVisible(), true);
  assert.equal(await decisionsPage.getByRole('button', {name: /decisions page$/}).count(), 0);
  assert.equal(await issuesPage.getByRole('status').innerText(), '1–2 of 2');
  assert.equal(await issuesPage.getByRole('button', {name: 'Previous issues page'}).isDisabled(), true);
  assert.equal(await issuesPage.getByRole('button', {name: 'Next issues page'}).isDisabled(), true);
  await issues.getByRole('button', {name: 'View test cases'}).click();
  await page.locator('[data-part="workspace"] header').getByText('Plan incomplete', {exact: true}).waitFor();
  assert.equal(await page.locator('[data-part="workspace"] header').getByText('WIP', {exact: true}).isVisible(), true);
  await page.locator('[data-part="inspector"]').getByText('Unknown', {exact: true}).waitFor();
  await page.locator('[data-part="plan-body"]').getByText('Not applyable', {exact: true}).waitFor();
});

test('the inspector keeps revision context and navigation visible while details scroll', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {url} = reviewFixture(t, 1, {title: 'Check every export criterion', applies: 'Export work',
    pass: 'Each selected row matches the approved date range. '.repeat(65).trim(),
    evidence: 'CSV fixture', decider: 'Reviewer', onFail: 'Revise the proposal'});
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 1390, height: 834}});
  await page.goto(url + '#roadmap');
  const inspector = page.locator('.ov-inspector');
  const navigation = inspector.getByRole('navigation', {name: 'Inspector views'});
  assert.match(await inspector.locator('header').innerText(), /R2/);
  await navigation.getByRole('button', {name: 'Gates', exact: true}).click();
  const body = inspector.getByRole('region', {name: 'Inspector content'});
  await body.getByText('Quality · Check every export criterion', {exact: true}).click();
  const headerBefore = (await navigation.boundingBox()).y;
  const scrollTop = await body.evaluate(node => { node.scrollTop = node.scrollHeight; return node.scrollTop; });
  assert.ok(scrollTop > 0);
  assert.equal((await navigation.boundingBox()).y, headerBefore);
  await navigation.getByRole('button', {name: 'Task', exact: true}).click();
  assert.equal(await body.evaluate(node => node.scrollTop), 0);
  assert.match(await body.innerText(), /CSV export.*Acceptance criteria/s);
  assert.doesNotMatch(await body.innerText(), /Coarse card|Estimate/);
});

test('history pins WIP groups and revisions above newer saved evidence', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {url, write, run} = reviewFixture(t);
  write('plan.json', {format_version: '1.2', applyable: false, complete: false, resource_changes: []});
  write('ast.json', {resources: [{address: 'fixture_bucket.reports'}]});
  run('scripts/infrastructure-evidence.mjs', '--stack', 'pending-stack', '--revision', 'I1', '--plan', 'plan.json');
  run('scripts/infrastructure-evidence.mjs', '--stack', 'pending-stack', '--revision', 'I2', '--ast', 'ast.json');
  run('scripts/infrastructure-evidence.mjs', '--stack', 'quiet-stack', '--revision', 'I1', '--ast', 'ast.json');

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 1440, height: 900}});
  await page.goto(url + '#infrastructure?revision=' +
    encodeURIComponent('.hamon/evidence/infrastructure-review/quiet-stack/I1.json'));
  const history = page.locator('[data-part="history"]');
  const groups = history.locator('details');
  assert.deepEqual(await groups.locator('summary strong').allTextContents(), ['pending-stack', 'quiet-stack']);
  const pending = groups.first();
  assert.equal(await pending.getByRole('button', {name: /I1.*WIP/}).isVisible(), true);
  assert.deepEqual(await pending.getByRole('button').locator('strong').allTextContents(), ['I1', 'I2']);
  assert.equal(await groups.last().getByRole('button', {pressed: true}).count(), 1);
  await pending.getByRole('button', {name: /I2/}).click();
  assert.equal(await pending.getByRole('button', {name: /I2/, pressed: true}).count(), 1);
});

test('review panels display their button icons alongside readable labels', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {cwd, url, write, run} = reviewFixture(t);
  write('design.md', '# CSV export screen');
  const designNode = {id: 'EXPORT', name: 'Export', summary: 'Download filtered rows', checks: ['CSV opens']};
  const designEdge = {from: 'EXPORT', to: 'RESULT', label: 'Returns the export'};
  const resultNode = {...designNode, id: 'RESULT', name: 'Result'};
  write('design.json', {
    title: 'CSV export', summary: 'Prepare the export interaction.', sourceProof: proof(cwd, 'design.md'),
    frontend: {nodes: [designNode, resultNode].map(node => ({...node, preview: {message: 'Export ready',
      action: 'Download CSV'}})), edges: [designEdge]},
    backend: {nodes: [designNode, resultNode].map(node => ({...node, contract: {response: 'CSV content'}})),
      edges: [designEdge]},
  });
  run('scripts/design-evidence.mjs', 'record', 'EXPORT', 'D1', 'design.json');
  execFileSync('git', ['init', '-q', '--template='], {cwd});
  write('.hamon/delivery/tasks/EXPORT.md', '```overdrive-checkpoint\n' + JSON.stringify({
    schemaVersion: 1, stage: 'review', status: 'in-progress', owner: 'Delivery',
  }) + '\n```\n');
  write('src/export.js', 'export const exportCsv = () => "csv";\n');
  write('architecture.json', {task: 'EXPORT', plan: 'P1', title: 'CSV export module', summary: 'Review the export.',
    changes: [{path: 'src/export.js', status: 'added'}], nodes: [
      {id: 'reports', kind: 'component', title: 'Reports', summary: 'Report generation'},
      {id: 'export', kind: 'file', component: 'reports', path: 'src/export.js', title: 'CSV export', summary: 'Formats CSV'},
    ], edges: [], entryPoints: ['export'], coverage: []});
  run('../overdrive-review/scripts/build-architecture.mjs', 'architecture.json',
    '.hamon/evidence/architecture-review/EXPORT/C1/index.html');
  write('ast.json', {resources: [{address: 'fixture_bucket.reports'},
    {address: 'fixture_policy.read', dependencies: ['fixture_bucket.reports']}]});
  run('scripts/infrastructure-evidence.mjs', '--stack', 'reports', '--revision', 'I1', '--ast', 'ast.json');

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 390, height: 850}});
  const controls = [];
  async function inspectButtons(context, selector) {
    const results = await page.locator(selector).evaluateAll(buttons => buttons.map(button => {
      const svg = button.querySelector('svg');
      const bounds = svg?.getBoundingClientRect();
      return {label: button.innerText.trim(), visibleIcon: Boolean(bounds?.width && bounds?.height),
        decorativeIcon: Boolean(svg?.closest('[aria-hidden="true"]'))};
    }));
    assert.ok(results.length, `No controls checked in ${context}`);
    controls.push(...results.map(result => ({context, ...result})));
  }
  await page.goto(url);
  await inspectButtons('Overview', '[data-part="home"] button.ov-icon-label:visible');
  const mapHeader = page.locator('[data-part="workspace"] > header');
  await page.getByRole('button',{name:'Delivery',exact:true}).click();
  await page.getByRole('button', {name: /^History.*Current revision/}).click();
  for (const [mode, status, wip] of [['Roadmap', 'Draft', true], ['Design', 'In review', true],
    ['Architecture', 'Quality pending', true], ['Infrastructure', 'Saved', false]]) {
    await page.getByRole('button', {name: mode, exact: true}).click();
    assert.equal(await mapHeader.getByText(status, {exact: true}).isVisible(), true, `${mode} progression`);
    assert.equal(await mapHeader.getByText('WIP', {exact: true}).isVisible(), wip, `${mode} WIP`);
    await inspectButtons(`${mode} workspace`, '[data-part="workspace"] button.ov-icon-label:visible');
    await inspectButtons(`${mode} inspector`, '.ov-inspector button.ov-icon-label:visible');
    await inspectButtons(`${mode} history`, '[data-part="history"] button:visible');
    await page.locator('.ov-graph.is-ready').waitFor();
    await inspectButtons(`${mode} map`, '[data-part="snapshot-body"] button.ov-node:visible');
    await inspectButtons(`${mode} map controls`, '[data-part="map-tools"] button:visible');
    if (mode !== 'Roadmap') {
      await page.locator('.ov-map-edge path.ov-map-trace').first().waitFor({state: 'attached'});
    }
    if (mode === 'Design') {
      assert.equal(await page.getByRole('heading', {name: 'System Design', exact: true}).isVisible(), true);
      assert.equal(await page.locator('.ov-map-edge').count(), 2);
    }
    if (mode === 'Infrastructure') {
      await page.getByText('Load local sources', {exact: true}).click();
      await inspectButtons('Load sources', '[data-part="source-form"] button:visible');
    }
    const map = page.locator('.ov-graph');
    const snapshot = await map.evaluateHandle(graph => graph);
    const cardIds = await map.locator('[data-map-card]').evaluateAll(cards => cards.map(card => card.dataset.mapCard));
    const edges = await map.locator('.ov-map-edge').count();
    await page.getByRole('button', {name: 'Flows', exact: true}).click();
    assert.equal(await map.evaluate((graph, original) => graph === original, snapshot), true, `${mode} keeps its map`);
    assert.deepEqual(await map.locator('[data-map-card]').evaluateAll(cards => cards.map(card => card.dataset.mapCard)), cardIds);
    assert.equal(await map.locator('.ov-map-edge').count(), edges);
    assert.equal(await map.locator('[aria-current="step"]').count(), 1);
    if (mode === 'Architecture') {
      await page.getByLabel('Walkthrough').selectOption({label: 'From CSV export'});
      assert.equal(await map.locator('[data-map-card="reports"]').count(), 1);
      assert.equal(await map.locator('.ov-map-edge.is-next').count(), 0);
    }
    await page.getByRole('button', {name: 'Snapshot', exact: true}).click();
    assert.equal(await map.evaluate((graph, original) => graph === original, snapshot), true);
    assert.equal(await map.locator('[aria-current="step"]').count(), 0);
    await snapshot.dispose();
  }
  if(!await page.getByRole('button', {name: 'Roadmap', exact: true}).isVisible())await page.getByRole('button',{name:'Delivery',exact:true}).click();
  await page.getByRole('button', {name: 'Roadmap', exact: true}).click();
  await page.getByRole('button', {name: 'Flows', exact: true}).click();
  assert.equal(await mapHeader.getByText('Draft', {exact: true}).isVisible(), true);
  await inspectButtons('Flow navigation', '[data-part="flow-controls"] button:visible');
  const missing = controls.filter(({label, visibleIcon, decorativeIcon}) => !label || !visibleIcon || !decorativeIcon);
  assert.deepEqual(missing, [], `Incomplete icon + label controls ${JSON.stringify(missing)}`);
});

test('one system design map preserves connection contracts, supporting details and old revisions', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {cwd, url, write, run} = reviewFixture(t, 1, {id: 'csv-checks', title: 'CSV checks',
    applies: 'Export work', pass: 'Check passes', evidence: 'Test result', decider: 'Reviewer', onFail: 'Revise',
    tasks: ['EXPORT'], enforceAt: 'implementation-exit', testTargets: {scenarios: 'all'}});
  write('design.md', '# Report system');
  const design = {title: 'Report export design', summary: 'Trace requests from the API to storage.',
    roadmapArtifact: '.hamon/delivery/roadmaps/reports/R2/index.html',
    sourceProof: proof(cwd, 'design.md')};
  const api = {id: 'api', name: 'Report API', summary: 'Accept report requests', checks: ['Validate filters']};
  const frontend = {nodes: [{...api, name: 'CSV export', preview: {message: 'Export CSV', action: 'Download'}}]};
  const backend = {nodes: [{...api, contract: {Response: '202 Accepted'}}],
    decisions: [{question: 'What is the response timeout?', owner: 'Delivery'}]};
  write('design.json', {...design, frontend, backend});
  run('scripts/design-evidence.mjs', 'record', 'EXPORT', 'D1', 'design.json');
  const system = {
    nodes: [{...api, details: {Boundary: 'Public API', 'Failure mode': 'Queue unavailable', Recovery: 'Return a retryable error'}},
      {id: 'queue', name: 'Export queue', summary: 'Buffer work', checks: ['Retain the original filter']},
      {id: 'legacy', name: 'Legacy export', summary: 'Runs synchronously', checks: []},
      {id: 'storage', name: 'Report storage', summary: 'Retains downloadable reports', checks: []}],
    edges: [{from: 'api', to: 'queue', label: 'Submit export job'}, {from: 'api', to: 'legacy', label: 'Start legacy export'}],
    decisions: [{question: 'How long should jobs be retained?', owner: 'Operations', rationale: 'Longer retention costs more.'}],
  };
  const earlier = {id: 'ADR-EXPORT-1', title: 'Export filter ownership', owner: 'Delivery',
    context: 'Preview and export use the same report filters.', choice: 'Normalize filters in each caller.',
    rationale: 'Each path can evolve by itself.', tradeoff: 'Keep the implementations aligned.',
    components: ['api'], verification: [{node: 'api', check: 'Validate filters'}]};
  write('design.json', {...design, system, architectureDecisions: [earlier]});
  run('scripts/design-evidence.mjs', 'record', 'EXPORT', 'D2', 'design.json');
  const priorDesign = proof(cwd, '.hamon/evidence/design-review/EXPORT/D2.json');
  system.nodes[2] = {id: 'worker', name: 'CSV worker', summary: 'Generate the report', checks: []};
  system.edges[1] = {from: 'queue', to: 'worker', label: 'Run export'};
  system.edges[0].contract = {Interface: 'export.requested.v1', Message: 'jobId: UUID\nregion: string',
    Delivery: 'At least once. Deduplicate by jobId.'};
  system.flows = [{name: 'Generate CSV', steps: ['api', 'queue', 'worker']},
    {name: 'Inspect storage', steps: ['storage']}];
  write('design.json', {...design, system, architectureDecisions: [{...earlier, id: 'ADR-EXPORT-2',
    choice: 'Normalize filters once.', rationale: 'Ensure both callers select the same rows.',
    tradeoff: 'Both callers depend on the same filter contract.', supersedes: {id: earlier.id, artifact: priorDesign}}],
    traceability: [{criterion: 'Export filtered rows', node: 'api', check: 'Validate filters',
      qualityRule: 'csv-checks', testScenarios: ['CSV-DATE-RANGE']}],
    testSuites: [{id: 'REPORT-EXPORT', name: 'CSV export integration', layer: 'Integration',
      setup: 'Seed rows on both sides of the selected date range.', verifier: 'node --test tests/export.test.mjs',
      scenarios: [{id: 'CSV-DATE-RANGE', name: 'Preview and download the same rows', cases: ['CSV-BOUNDARY'],
        types: ['e2e', 'regression'],
        action: 'Preview and export with the same region and dates.', expected: 'The preview count equals the CSV data-row count.'}],
      cases: [{id: 'CSV-BOUNDARY', name: 'Include the end date',
        action: 'Export a range ending on a report date.', expected: 'The row on the end date is included.'},
      {id: 'CSV-INVALID', name: 'Reject a reversed range', types: ['unit'],
        action: 'Validate reversed dates.', expected: 'Validation returns an error.'}]}],
    frontend: {nodes: [{...frontend.nodes[0], preview: {...frontend.nodes[0].preview, error: true}}]},
    backend: {...backend, nodes: [{...backend.nodes[0], contract: {Response: '200 OK'}}]}});
  run('scripts/design-evidence.mjs', 'record', 'EXPORT', 'D3', 'design.json');

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 390, height: 850}});
  await page.goto(url + '#design');
  const button = name => page.getByRole('button', {name, exact: true});
  const workspace = page.locator('[data-part="workspace"]');
  const inspector = page.locator('[data-part="inspector"]');
  assert.equal(await page.getByRole('heading', {name: 'System Design', exact: true}).isVisible(), true);
  assert.equal(await button('Frontend').count(), 0);
  assert.equal(await button('Backend').count(), 0);
  await workspace.locator('.ov-graph.is-ready').waitFor();
  assert.equal(await workspace.locator('[data-map-card]').count(), 4);
  assert.equal(await workspace.getByText('CSV export', {exact: true}).count(), 0);
  await button('Traceability').click();
  assert.match(await inspector.innerText(), /Export filtered rows.*Report API.*Validate filters.*csv-checks.*CSV-DATE-RANGE/s);
  await button('Test suite').click();
  assert.match(await inspector.innerText(), /1 suite.*1 scenario.*2 cases/s);
  assert.match(await inspector.innerText(), /CSV export integration.*Integration.*Seed rows.*node --test/s);
  const typeMarks = name => inspector.locator('summary').filter({has: page.getByText(name, {exact: true})})
    .locator('[data-test-type]').allTextContents();
  assert.deepEqual(await typeMarks('Preview and download the same rows'), ['E2E', 'Regression']);
  assert.deepEqual(await typeMarks('Include the end date'), ['Integration']);
  assert.deepEqual(await typeMarks('Reject a reversed range'), ['Unit']);
  await inspector.getByText('Preview and download the same rows', {exact: true}).click();
  assert.match(await inspector.innerText(), /The preview count equals the CSV data-row count.*CSV-BOUNDARY.*Export filtered rows.*csv-checks/s);
  await inspector.getByText('Include the end date', {exact: true}).click();
  assert.match(await inspector.innerText(), /The row on the end date is included/);
  await button('Design details').click();
  await inspector.getByText('Frontend · 1 screen', {exact: true}).click();
  await inspector.getByText('CSV export', {exact: true}).click();
  assert.match(await inspector.innerText(), /Screen preview.*Export CSV.*Download/s);
  await inspector.getByText('Backend · 1 service step', {exact: true}).click();
  await inspector.getByText('Report API', {exact: true}).click();
  assert.match(await inspector.innerText(), /Response.*200 OK/s);
  await button('Component').click();
  assert.match(await inspector.innerText(), /System details.*Queue unavailable.*Return a retryable error/s);
  assert.match(await inspector.innerText(), /Export filter ownership.*Normalize filters once.*Validate filters/s);
  assert.equal(await inspector.getByRole('button', {name: /Proposes to supersede ADR-EXPORT-1/}).count(), 1);
  const dataContract = inspector.getByText('Data contract', {exact: true});
  assert.equal(await dataContract.count(), 1);
  await dataContract.click();
  assert.match(await inspector.innerText(), /Outgoing.*Submit export job.*Export queue/s);
  assert.match(await inspector.innerText(), /export\.requested\.v1.*jobId: UUID\s+region: string/s);
  await button('Flows').click();
  assert.match(await page.locator('[data-part="flow-next"]').innerText(), /Submit export job.*Export queue/);
  const contextCard = workspace.locator('[data-node="storage"]');
  await contextCard.focus();
  await contextCard.click();
  assert.match(await inspector.innerText(), /Report storage/);
  assert.equal(await workspace.locator('[aria-current="step"]').getAttribute('data-node'), 'api');
  assert.equal(await contextCard.getAttribute('aria-pressed'), 'true');
  assert.equal(await workspace.locator('.ov-map-edge.is-next title').textContent(), 'Submit export job');
  await workspace.getByRole('button', {name: 'Next', exact: true}).click();
  assert.match(await inspector.innerText(), /Export queue/);
  await page.getByLabel('Walkthrough').selectOption({label: 'Inspect storage'});
  assert.equal(await page.locator('[data-part="flow-title"]').innerText(), 'Report storage');
  await page.getByLabel('Walkthrough').selectOption({label: 'Generate CSV'});
  await page.getByLabel('Jump to step').selectOption('1');
  assert.equal(await page.locator('[data-part="flow-title"]').innerText(), 'Export queue');
  assert.match(await inspector.innerText(), /Incoming.*Submit export job.*Report API/s);
  await dataContract.click();
  assert.match(await inspector.innerText(), /Deduplicate by jobId/);
  await inspector.getByRole('button', {name: 'CSV worker', exact: true}).click();
  assert.equal(await page.locator('[data-part="flow-title"]').innerText(), 'CSV worker');
  await button('Compare').click();
  const card = (id, change) => workspace.locator(`[data-node="${id}"][data-change="${change}"]`);
  await card('api', 'edited').waitFor({state: 'visible'});
  assert.match(await card('worker', 'added').innerText(), /CSV worker.*Added/s);
  assert.match(await card('legacy', 'deleted').innerText(), /Legacy export.*Deleted/s);
  assert.equal(await workspace.locator('[data-node="storage"]').getAttribute('data-change'), null);
  assert.equal(await workspace.locator('.ov-map-edge[data-change="edited"]').count(), 1);
  assert.equal(await workspace.locator('.ov-map-edge[data-change="deleted"]').count(), 1);
  await card('api', 'edited').click();
  await dataContract.click();
  assert.match(await inspector.innerText(), /export\.requested\.v1/);
  await button('Evidence').click();
  await inspector.getByText('Revision field changes', {exact: true}).click();
  assert.match(await inspector.innerText(), /Architecture decision · ADR-EXPORT-2.*Supersedes.*ADR-EXPORT-1/s);
  await button('Component').click();
  await button('Fit map').click();
  await card('legacy', 'deleted').click();
  assert.match(await inspector.innerText(), /Deleted.*D2.*Legacy export.*Runs synchronously/s);
  assert.match(await inspector.getByRole('group', {name: 'Card changes'}).innerText(), /Only in the baseline revision/);
  await workspace.locator('[data-node="storage"]').click();
  assert.match(await inspector.getByRole('group', {name: 'Card changes'}).innerText(), /Unchanged/);

  const compareBase = page.getByLabel('Compare with');
  await compareBase.selectOption({label: 'D1 · In review'});
  await card('api', 'added').waitFor({state: 'visible'});
  assert.equal(await workspace.locator('[data-node="legacy"]').count(), 0);
  await button('Evidence').click();
  await inspector.getByText('Revision field changes', {exact: true}).click();
  assert.match(await inspector.innerText(), /Backend.*202 Accepted.*200 OK/s);
  assert.match(await inspector.innerText(), /CSV export integration.*The row on the end date is included/s);
  assert.match(await inspector.innerText(), /Type.*E2E, Regression/);

  await page.locator('[data-part="inspector-panel"]').getByRole('button',{name:'Decisions',exact:true}).click();
  await inspector.getByRole('button', {name: /Proposes to supersede ADR-EXPORT-1/}).click();
  assert.match(await inspector.innerText(), /ADR-EXPORT-1.*Normalize filters in each caller/s);

  await button('Overview').click();
  const decision = page.getByRole('button', {name: 'Review decision for How long should jobs be retained? (D3)', exact: true});
  assert.equal(await decision.isVisible(), true);
  await decision.click();
  assert.match(await inspector.innerText(), /Longer retention costs more/);
  assert.match(await inspector.innerText(), /What is the response timeout/);
  const history = page.locator('[data-part="history"]');
  await page.getByRole('button', {name: /^History.*Current revision/}).click();
  await history.getByRole('button', {name: /D1.*In review/}).click();
  await workspace.locator('.ov-graph.is-ready').waitFor();
  assert.match(await workspace.innerText(), /Showing saved screens and service steps/);
  assert.equal(await workspace.locator('[data-map-card]').count(), 2);
  await button('Test suite').click();
  assert.match(await inspector.innerText(), /No test suite design saved for this revision/);
  await button('Traceability').click();
  assert.match(await inspector.innerText(), /Criteria without a saved trace.*Export filtered rows/s);
  await history.getByRole('button', {name: /D3.*In review/}).click();
  await workspace.locator('.ov-graph.is-ready').waitFor();
  assert.equal(await workspace.locator('[data-map-card]').count(), 4);
  const legacy = '.hamon/evidence/design-review/EXPORT/D1.json';
  await page.goto(url + '#design?revision=' + encodeURIComponent(legacy) + '&track=backend');
  assert.equal(await button('Design details').getAttribute('aria-pressed'), 'true');
  await inspector.getByText('Report API', {exact: true}).click();
  assert.match(await inspector.innerText(), /202 Accepted/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
});

test('code cards trace to exact design components, roadmap criteria, and approved scope', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {cwd, url, write, run} = reviewFixture(t, 1, {id: 'csv-checks', title: 'CSV checks',
    applies: 'Export work', pass: 'Check passes', evidence: 'Test result', decider: 'Reviewer', onFail: 'Revise',
    tasks: ['EXPORT'], enforceAt: 'implementation-exit', testTargets: {cases: 'all'}});
  execFileSync('git', ['init', '-q', '--template='], {cwd});
  const road = '.hamon/delivery/roadmaps/reports/R2/index.html';
  write('design.md', 'CSV export design');
  const api = {id: 'csv-api', name: 'CSV API', summary: 'Validates export filters', checks: ['Apply the selected range']};
  const design = {title: 'CSV design', summary: 'Apply dates when exporting rows', roadmapArtifact: road,
    sourceProof: proof(cwd, 'design.md'), system: {nodes: [api]},
    traceability: [{criterion: 'Export filtered rows', node: api.id, check: api.checks[0],
      qualityRule: 'csv-checks', testCases: ['CSV-RANGE']}]};
  write('design.json', design);
  run('scripts/design-evidence.mjs', 'record', 'EXPORT', 'D1', 'design.json');
  write('design.json', {...design, system: {nodes: [{...api, name: 'New CSV API'}]}});
  run('scripts/design-evidence.mjs', 'record', 'EXPORT', 'D2', 'design.json');

  write('plan.md', '# Plan\n\nImplement filtered exports.\n');
  write('src/csv.js', 'export const csv = () => [];\n');
  const designPath = '.hamon/evidence/design-review/EXPORT/D1.json';
  const workflow = '.hamon/evidence/workflow/EXPORT.json';
  const source = proof(cwd, 'R2.md');
  const artifact = proof(cwd, road);
  const scope = ['src/csv.js'];
  const plan = proof(cwd, 'plan.md');
  const record = {schemaVersion: 3, task: 'EXPORT', inventory: capture(cwd, scope, undefined, GIT_INVENTORY_FORMAT), roadmap: {
    id: 'R2', source, artifact, approval: {by: 'Reviewer', reference: 'R2 review', sha256: source.sha256, artifactSha256: artifact.sha256}},
    plan: {id: 'P1', source: plan, scope, endpoint: 'local worktree', design: {artifact: proof(cwd, designPath)},
      approval: {by: 'Reviewer', reference: 'Plan review', sha256: plan.sha256, roadmapSha256: source.sha256}},
    quality: {checks: ['csv-checks'], verifiers: {'csv-checks': {command: 'node --test'}},
      testTargets: {'csv-checks': {cases: {ids: ['CSV-RANGE'], minimumPassed: 1}}},
      testPaths: [], productionPaths: [], nonCodePaths: scope}};
  record.plan.approval.termsSha256 = reviewedTermsDigest(cwd, record);
  write(workflow, record);
  const map = {task: 'EXPORT', plan: 'P1', workflow, title: 'CSV Blueprint', summary: 'Follow the CSV entry point',
    nodes: [{id: 'exporter', kind: 'component', title: 'Export module', summary: 'Filters CSV rows'},
      {id: 'source', kind: 'file', title: 'CSV implementation', summary: 'Serializes filtered rows', path: scope[0], component: 'exporter'}],
    edges: [], entryPoints: ['source'], coverage: []};
  const build = '../overdrive-review/scripts/build-architecture.mjs';
  write('map.json', {...map, nodes: [{...map.nodes[0], designNodes: ['missing']}, map.nodes[1]]});
  assert.throws(() => run(build, '--implementation', 'map.json'), /Unknown System Design node.*missing/i);
  write('map.json', {...map, nodes: [{...map.nodes[0], designNodes: [api.id]}, map.nodes[1]]});
  const output = run(build, '--implementation', 'map.json').toString();
  const revision = output.match(/at .*?(\.hamon\/evidence\/architecture-review\/[^\n]+\/index\.html)/)[1];
  assert.match(run(build, '--check', revision).toString(), /Verified EXPORT implementation map/);

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 1440, height: 900}});
  const architectureURL = url + '#architecture?revision=' + encodeURIComponent(revision) + '&node=source&inspector=traceability';
  await page.goto(architectureURL);
  const inspector = page.locator('[data-part="inspector"]');
  const trace = page.locator('.ov-inspector header').getByRole('button', {name: 'Traceability', exact: true});
  assert.equal(await trace.getAttribute('aria-pressed'), 'true');
  await page.locator('.ov-graph.is-ready').waitFor();
  await page.getByRole('button', {name: 'Fit map'}).click();
  await page.locator('[data-map-card="exporter"]').click();
  assert.match(await inspector.innerText(), /Export module.*D1.*CSV API/s);
  await page.locator('[data-map-card="source"]').click();
  assert.match(await inspector.innerText(), /CSV implementation.*src\/csv\.js.*Export module.*D1.*CSV API.*Export filtered rows.*CSV-RANGE/s);
  assert.match(await inspector.innerText(), /Roadmap R2.*In scope.*Export.*Approved plan scope.*Paths.*src\/csv\.js/s);
  const planLink = inspector.getByRole('button', {name: /Open plan scope.*P1/});
  assert.equal(await planLink.isVisible(), true);
  await inspector.getByRole('button', {name: /Open design component.*CSV API.*D1/}).click();
  assert.match(await inspector.innerText(), /CSV API.*Apply the selected range/s);
  assert.doesNotMatch(await inspector.innerText(), /New CSV API/);
  await inspector.getByRole('button', {name: /Open roadmap task.*R2/}).click();
  assert.match(await inspector.innerText(), /CSV export.*Acceptance criteria.*Export filtered rows/s);
  await page.getByRole('button', {name: 'Architecture', exact: true}).click();
  await planLink.click();
  assert.match(await inspector.innerText(), /Plan scope.*src\/csv\.js/s);

  write('design.md', 'Source changed after approval');
  run('scripts/workspace-review.mjs');
  await page.goto(architectureURL);
  await page.reload();
  assert.match(await inspector.innerText(), /recorded Design revision could not be verified/i);
  assert.equal(await inspector.getByRole('button', {name: /Open design component/}).count(), 0);
});

test('Changes groups saved worktree paths in a collapsible tree and retains Git statuses', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {cwd, url, write, run} = reviewFixture(t);
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {cwd});
  git('init', '-q', '--template=');
  write('.gitignore', '*.local\n');
  write('src/report.js', 'export const report = [];\n');
  write('src/old name.js', 'export const enabled = true;\n');
  write('src/recreated.js', 'Old file');
  git('add', '.gitignore', 'R1.md', 'R2.md', 'roadmap.json', 'src');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'Baseline');
  write('src/report.js', 'export const report = [1];\n');
  git('add', 'src/report.js');
  write('src/report.js', 'export const report = [1, 2];\n');
  mkdirSync(join(cwd, 'src/previews'));
  git('mv', 'src/old name.js', 'src/previews/new name.js');
  git('rm', '-q', 'src/recreated.js');
  write('src/recreated.js', 'New file at the same path');
  write('src/previews/preview.js', 'fixture body omitted from the generated review');
  write('ignored.local', 'ignored fixture');
  write('.hamon/scratch/temporary.js', 'temporary fixture');
  run('scripts/workspace-review.mjs');

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 390, height: 850}});
  await page.goto(url);
  await page.getByRole('button', {name: 'View changes', exact: true}).click();
  const files = page.getByRole('list', {name: 'Changed files'});
  const entry = path => files.locator('[data-change-path="' + path + '"]');
  const sourceFolder = files.locator('details[data-change-directory="src"]');
  const previewFolder = sourceFolder.locator('details[data-change-directory="src/previews"]');
  assert.equal(await files.locator('[data-change-path]').count(), 4);
  assert.match(await sourceFolder.locator(':scope > summary').innerText(), /src.*4 files/s);
  assert.equal(await previewFolder.locator('[data-change-path]').count(), 2);
  assert.equal(await entry('src/previews/preview.js').locator('code').innerText(), 'preview.js');
  assert.match(await entry('src/report.js').innerText(), /Staged · Modified.*Unstaged · Modified/s);
  assert.match(await entry('src/previews/new name.js').innerText(), /src\/old name\.js.*Staged · Renamed/s);
  assert.match(await entry('src/previews/preview.js').innerText(), /Untracked/);
  const recreated = await entry('src/recreated.js').innerText();
  assert.match(recreated, /Staged · Deleted/);
  assert.match(recreated, /Untracked/);
  assert.doesNotMatch(await page.content(), /fixture body omitted from the generated review/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await sourceFolder.locator(':scope > summary').press('Enter');
  assert.equal(await entry('src/report.js').isVisible(), false);
  await page.getByRole('button', {name: 'Overview', exact: true}).click();
  await page.getByRole('button', {name: 'View changes', exact: true}).click();
  assert.equal(await entry('src/report.js').isVisible(), false);
  await sourceFolder.locator(':scope > summary').click();
  assert.equal(await entry('src/report.js').isVisible(), true);
  await page.goto(url + '#changes');
  await page.reload();
  assert.equal(await files.locator('[data-change-path]').count(), 4);
});

test('the Code map lists the selected candidate’s changed files and opens the mapped file', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {cwd, url, write, run} = reviewFixture(t);
  execFileSync('git', ['init', '-q', '--template='], {cwd});
  write('src/report.js', 'export const report = [];\n');
  write('src/preview.js', 'export const preview = [];\n');
  function saveCandidate(version, changes, file, task = 'EXPORT', extraNodes = []) {
    const path = '.hamon/evidence/architecture-review/' + task + '/' + version + '/index.html';
    write('architecture.json', {task, plan: 'P1', title: 'Reports candidate', summary: 'Export code review.',
      changes, nodes: [{id: 'reports', kind: 'component', title: 'Reports', summary: 'Report generation'},
        {id: 'report', kind: 'file', component: 'reports', path: file, title: 'Report module', summary: 'Formats CSV'},
        ...extraNodes],
      edges: [], entryPoints: ['report'], coverage: []});
    run('../overdrive-review/scripts/build-architecture.mjs', 'architecture.json', path);
    return path;
  }
  const c1 = saveCandidate('C1', [{path: 'src/report.js', status: 'modified'}, {path: 'src/old.js', status: 'deleted'}], 'src/report.js');
  write('src/report.js', 'export const report = ["date"];\n');
  saveCandidate('C2', [{path: 'src/report.js', status: 'modified'}, {path: 'src/preview.js', status: 'added'}], 'src/report.js',
    'EXPORT', [{id: 'preview', kind: 'file', component: 'reports', path: 'src/preview.js', title: 'Preview', summary: 'Previews CSV'}]);
  saveCandidate('C1', [{path: 'src/preview.js', status: 'modified'}], 'src/preview.js', 'EXPORT-ARCHIVE');
  write('unrelated.js', 'Other worktree change');
  run('scripts/workspace-review.mjs');

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 390, height: 850}});
  await page.goto(url + '#architecture?revision=' + encodeURIComponent(c1));
  const workspace = page.locator('[data-part="workspace"]');
  const history = page.locator('[data-part="history"]');
  await page.getByRole('button', {name: /^History.*Current revision/}).click();
  const group = id => history.locator('details').filter({has: page.locator('summary').getByText(id, {exact: true})});
  const revisionButton = (id, revision) => group(id).getByRole('button', {name: new RegExp(revision + '.*Saved candidate')});
  assert.equal(await revisionButton('EXPORT', 'C1').isVisible(), true);
  assert.equal(await revisionButton('EXPORT-ARCHIVE', 'C1').isVisible(), false);
  const summary = workspace.locator('summary').filter({hasText: 'Changed files'});
  assert.equal(await summary.count(), 1);
  assert.match(await summary.innerText(), /1 modified.*1 deleted/s);
  await summary.click();
  const files = workspace.getByRole('list', {name: 'Candidate changed files'});
  const sourceFolder = files.locator('details[data-change-directory="src"]');
  assert.match(await sourceFolder.locator(':scope > summary').innerText(), /src.*2 files/s);
  assert.match(await files.innerText(), /old\.js.*Deleted/s);
  assert.doesNotMatch(await files.innerText(), /unrelated\.js|preview\.js/);
  await files.getByRole('button', {name: 'src/report.js', exact: true}).click();
  const inspector = page.locator('[data-part="inspector"]');
  assert.match(await inspector.innerText(), /Source path.*src\/report\.js.*Candidate change.*Modified/s);

  await page.getByRole('button', {name: 'Compare', exact: true}).click();
  await workspace.locator('[data-node="report"][data-change="edited"]').waitFor({state: 'visible'});
  assert.equal(await workspace.locator('[data-node="preview"][data-change="deleted"]').isVisible(), true);
  assert.match(await inspector.innerText(), /Saved file content or mode changed/);
  await revisionButton('EXPORT', 'C2').click();
  assert.equal(await page.getByRole('button', {name: 'Snapshot', exact: true}).getAttribute('aria-pressed'), 'true');
  assert.match(await summary.innerText(), /1 added/);
  await summary.click();
  assert.match(await files.innerText(), /preview\.js.*Added/s);
  assert.match(await files.innerText(), /report\.js.*Modified/s);
  await group('EXPORT-ARCHIVE').locator('summary').click();
  await revisionButton('EXPORT-ARCHIVE', 'C1').click();
  assert.match(await summary.innerText(), /1 modified/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  const historyPanel = page.locator('[data-part="history-panel"]');
  const mobileHistory = await historyPanel.boundingBox();
  const mobileMap = await workspace.boundingBox();
  assert.ok(mobileHistory.y + mobileHistory.height <= mobileMap.y, 'History sits above the map on a narrow screen');

  await page.setViewportSize({width: 1440, height: 900});
  const desktopHistory = await historyPanel.boundingBox();
  const desktopMap = await workspace.boundingBox();
  assert.ok(desktopHistory.x + desktopHistory.width <= desktopMap.x, 'History sits beside the map on a wide screen');
  assert.equal(desktopHistory.y, desktopMap.y);
  const timestamp = revisionButton('EXPORT-ARCHIVE', 'C1').locator('time');
  const exactTime = await timestamp.getAttribute('datetime');
  assert.ok(Number.isFinite(Date.parse(exactTime)));
  assert.notEqual(await timestamp.innerText(), exactTime);
});

test('live Changes follows Git staging and commits without losing folder state', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {cwd, write} = reviewFixture(t);
  const {serveWorkspaceReview} = await import(new URL('scripts/workspace-review.mjs', packageRoot));
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false',
    '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], {cwd});
  git('init', '-q', '--template=');
  write('src/report.js', 'Baseline');
  git('add', '.');
  git('commit', '-qm', 'Baseline');
  write('src/report.js', 'Staged report\n');
  git('add', 'src/report.js');
  write('src/report.js', 'Modified report\n');
  const {server, url} = await serveWorkspaceReview(cwd);
  t.after(() => server.close());
  assert.equal(server.address().address, '127.0.0.1');
  assert.equal((await fetch(new URL('.git/config', url))).status, 404);
  assert.equal((await fetch(new URL('changes.json', url), {method: 'POST'})).status, 405);
  const diffURL = path => new URL('file-diff.json?' + new URLSearchParams({path}), url);
  assert.equal((await fetch(diffURL('src/report.js'), {headers: {'Sec-Fetch-Site': 'cross-site'}})).status, 403);
  assert.equal((await fetch(diffURL('.hamon/review/index.html'))).status, 404);
  assert.equal((await fetch(diffURL('../report.js'))).status, 404);

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url + '#changes');
  await page.getByText('Git worktree · Live sync', {exact: true}).waitFor();
  const folder = page.locator('details[data-change-directory="src"]');
  const heading = folder.locator(':scope > summary');
  const report = folder.locator('[data-change-path="src/report.js"]');
  await report.getByText('report.js', {exact: true}).click();
  await report.getByText('+Staged report', {exact: true}).waitFor();
  assert.match(await report.innerText(), /Staged.*-Baseline.*\+Staged report.*Unstaged.*-Staged report.*\+Modified report/s);
  write('src/report.js', 'Refreshed report\n');
  await report.getByRole('button', {name: 'Refresh diff for src/report.js'}).click();
  await report.getByText('+Refreshed report', {exact: true}).waitFor();
  await heading.click();
  write('src/nested/preview.js', 'File contents stay in the workspace');
  await heading.getByText('2 files', {exact: true}).waitFor();
  const preview = folder.locator('[data-change-path="src/nested/preview.js"]');
  assert.equal(await preview.isVisible(), false);
  await heading.click();
  await preview.getByText('Untracked', {exact: true}).waitFor();
  assert.doesNotMatch(await page.content(), /File contents stay in the workspace/);
  await preview.getByText('preview.js', {exact: true}).click();
  await preview.getByText('+File contents stay in the workspace', {exact: true}).waitFor();
  git('add', 'src/nested/preview.js');
  await preview.getByText('Staged · Added', {exact: true}).waitFor();
  await preview.getByText('+File contents stay in the workspace', {exact: true}).waitFor();
  await page.getByRole('button', {name: 'Overview', exact: true}).click();
  const overview = page.locator('[data-part="home-changes"]');
  await overview.getByText('2 changed files', {exact: true}).waitFor();
  git('add', 'src/report.js');
  git('commit', '-qm', 'Update files');
  await overview.getByText('0 changed files', {exact: true}).waitFor();
  if(!await page.getByRole('button',{name: 'Changes', exact: true}).isVisible())await page.getByRole('button',{name:'Delivery',exact:true}).click();
  await page.getByRole('button', {name: 'Changes', exact: true}).click();
  await page.getByText('No code changes in this worktree.', {exact: true}).waitFor();

  server.close();
  await page.getByText('Git sync interrupted · Showing last known changes', {exact: true}).waitFor();
  assert.equal(await page.getByText('No code changes in this worktree.', {exact: true}).isVisible(), true);
});

test('dense maps keep cards readable and let reviewers reach later tasks and flow steps', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const taskCount = 18;
  const {url} = reviewFixture(t, taskCount);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 1440, height: 900}});
  page.setDefaultTimeout(8_000);
  const map = page.locator('.ov-graph');
  const layouts = [];
  for (const width of [1440, 768, 390, 360]) {
    await page.setViewportSize({width, height: 900});
    await page.goto(url + '#roadmap');
    await page.locator('.ov-map-edge path.ov-map-trace').first().waitFor({state: 'attached'});
    const layout = await map.evaluate(graph => {
      const nodes = [...graph.querySelectorAll('.ov-node')];
      return {
        count: nodes.length,
        edges: graph.querySelectorAll('.ov-map-edge').length,
        narrowest: Math.min(...nodes.map(node => node.offsetWidth)),
        columns: new Set(nodes.map(node => node.offsetLeft)).size,
        pageWidth: document.documentElement.scrollWidth,
      };
    });
    layouts.push({viewport: width, ...layout});
  }
  for (const layout of layouts) {
    assert.equal(layout.count, taskCount);
    assert.equal(layout.edges, taskCount - 1);
    assert.ok(layout.pageWidth === layout.viewport && layout.narrowest >= 159 && layout.columns > 1,
      `Dense map measurements ${JSON.stringify(layouts)}`);
  }

  for (const width of [1440, 390]) {
    await page.setViewportSize({width, height: 900});
    await page.goto(url + '#roadmap');
    await page.getByRole('button', {name: 'Snapshot', exact: true}).click();
    await page.locator('.ov-map-edge path.ov-map-trace').first().waitFor({state: 'attached'});
    const zoom = page.locator('[data-map-zoom]');
    const initialZoom = await zoom.innerText();
    const viewport = page.locator('.ov-map-viewport');
    await viewport.focus();
    const originalCamera = await map.evaluate(graph => graph.style.transform);
    await page.keyboard.press('ArrowRight');
    const keyboardCamera = await map.evaluate(graph => graph.style.transform);
    assert.notEqual(keyboardCamera, originalCamera);
    if (width === 1440) {
      const frame = await viewport.boundingBox();
      await page.mouse.move(frame.x + 8, frame.y + 12);
      await page.mouse.down();
      await page.mouse.move(frame.x + 93, frame.y + 60);
      await page.mouse.up();
      assert.notEqual(await map.evaluate(graph => graph.style.transform), keyboardCamera);
    }
    await page.getByRole('button', {name: 'Fit map', exact: true}).click();
    assert.ok(Number.parseInt(await zoom.innerText(), 10) < Number.parseInt(initialZoom, 10));
    await page.getByRole('button', {name: 'Zoom in', exact: true}).click();
    await map.locator('[data-node="EXPORT-18"]').focus();
    await map.locator('[data-node="EXPORT-18"]').click();
    assert.match(await page.locator('[data-part="inspector"]').innerText(), /Export report segment 18/);
    await page.getByRole('button', {name: 'Flows', exact: true}).click();
    await page.getByLabel('Jump to step').selectOption('16');
    assert.equal(await page.locator('[data-part="flow-progress"]').innerText(), 'Step 17 of 18');
    assert.equal(await map.locator('.ov-node').count(), taskCount);
    const flow = await map.locator('[aria-current="step"]').evaluate(active => {
      const visible = active.closest('.ov-map-viewport').getBoundingClientRect();
      const current = active.getBoundingClientRect();
      return {width: current.width, visible: current.top >= visible.top - 1 && current.bottom <= visible.bottom + 1 &&
        current.left >= visible.left - 1 && current.right <= visible.right + 1};
    });
    assert.ok(flow.width >= 159 && flow.visible, `Step 17 at ${width}px: ${JSON.stringify(flow)}`);
    const connector = map.locator('.ov-flow-line');
    await page.waitForFunction(() => Boolean(document.querySelector('.ov-flow-line')?.getAttribute('d')));
    assert.match(await connector.getAttribute('d'), /^M/);
    await page.getByRole('button', {name: 'Next', exact: true}).click();
    assert.equal(await page.locator('[data-part="flow-title"]').innerText(), 'Export report segment 18');

    await page.getByLabel('Jump to step').selectOption('0');
    assert.equal(await page.locator('[data-part="flow-progress"]').innerText(), 'Step 1 of 18');
  }
});
