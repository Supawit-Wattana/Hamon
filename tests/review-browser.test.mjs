import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { proof } from '../skills/overdrive/scripts/evidence.mjs';

const packageRoot = new URL('../skills/overdrive/', import.meta.url);
const playwrightPath = process.env.OVERDRIVE_PLAYWRIGHT_PATH;

function reviewFixture(t, taskCount = 1) {
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-browser-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const write = (path, data) => {
    const destination = join(cwd, path);
    mkdirSync(dirname(destination), {recursive: true});
    writeFileSync(destination, typeof data === 'string' ? data : JSON.stringify(data));
  };
  const run = (file, ...args) => execFileSync(process.execPath, [fileURLToPath(new URL(file, packageRoot)), ...args], {cwd});
  const head = '.overdrive/evidence/roadmap-review/reports';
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
      gates: {approve: [rule], quality: [rule]}, decisions: [], tasks});
    run('subskills/overdrive-review/scripts/build-roadmap.mjs', 'roadmap.json', `${head}/${version}/index.html`);
  }
  return {cwd, url: pathToFileURL(join(cwd, '.overdrive/review/index.html')).href, write, run};
}

test('the generated review preserves usable history, theme, and IaC across reloads', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {url, write, run} = reviewFixture(t);
  write('plan.json', {format_version: '1.2', resource_changes: [{address: 'fixture_bucket.reports',
    change: {actions: ['create'], after: {secret: 'private fixture value'}, after_sensitive: {secret: true}}}]});
  run('scripts/infrastructure-evidence.mjs', '--stack', 'reports', '--revision', 'I1', '--plan', 'plan.json');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, colorScheme: 'light', viewport: {width: 360, height: 740}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const part = name => page.locator(`[data-part="${name}"]`);
  const select = page.getByLabel('Theme', {exact: true});
  const scheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  const color = () => page.locator('#overdrive-review').evaluate(node => getComputedStyle(node).backgroundColor);

  await page.goto(url);
  assert.equal(await select.inputValue(), 'system-default');
  const light = await color();
  await page.emulateMedia({colorScheme: 'dark'});
  const dark = await color();
  assert.notEqual(dark, light);
  await select.selectOption('light');
  await page.reload();
  assert.equal(await select.inputValue(), 'light');
  assert.equal(await scheme(), 'light');
  assert.equal(await color(), light);
  await select.selectOption('system-default');
  assert.equal(await color(), dark);

  await page.getByRole('button', {name: 'Roadmap', exact: true}).click();
  const wip = () => part('workspace').getByText('WIP', {exact: true}).isVisible();
  assert.equal(await wip(), true);
  assert.equal(await part('history').getByRole('button', {name: /R2.*WIP/}).count(), 1);
  await part('history').getByRole('button', {name: /R1.*Draft/}).click();
  assert.equal(await wip(), false);
  await part('history').getByRole('button', {name: /R2.*Draft/}).click();
  await page.locator('[data-view="compare"]').click();
  assert.match(await part('snapshot-body').innerText(), /Export all rows.*Export filtered rows/s);
  await page.locator('[data-view="flows"]').click();
  assert.equal(await wip(), true);
  assert.equal(await part('flow-title').innerText(), 'CSV export');
  await page.locator('.ov-inspector button[data-inspector="gates"]').click();
  assert.match(await part('inspector').innerText(), /Check the export criteria/);

  await page.getByRole('button', {name: 'Infrastructure as Code', exact: true}).click();
  assert.equal(await wip(), true);
  await page.locator('.ov-graph.is-ready').waitFor();
  assert.match(await part('snapshot-body').innerText(), /fixture_bucket\.reports/);
  await page.goto(url + '#infrastructure?revision=' + encodeURIComponent('.overdrive/evidence/infrastructure-review/reports/I1.json'));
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
  await issues.getByRole('button', {name: 'View test cases'}).click();
  await page.locator('[data-part="workspace"] header').getByText('Plan incomplete', {exact: true}).waitFor();
  assert.equal(await page.locator('[data-part="workspace"] header').getByText('WIP', {exact: true}).isVisible(), true);
  await page.locator('[data-part="inspector"]').getByText('Unknown', {exact: true}).waitFor();
  await page.locator('[data-part="plan-body"]').getByText('Not applyable', {exact: true}).waitFor();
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
  write('.overdrive/tasks/EXPORT.md', '```overdrive-checkpoint\n' + JSON.stringify({
    schemaVersion: 1, stage: 'review', status: 'in-progress', owner: 'Delivery',
  }) + '\n```\n');
  write('src/export.js', 'export const exportCsv = () => "csv";\n');
  write('architecture.json', {task: 'EXPORT', plan: 'P1', title: 'CSV export module', summary: 'Review the export.',
    changes: [{path: 'src/export.js', status: 'added'}], nodes: [
      {id: 'reports', kind: 'component', title: 'Reports', summary: 'Report generation'},
      {id: 'export', kind: 'file', component: 'reports', path: 'src/export.js', title: 'CSV export', summary: 'Formats CSV'},
    ], edges: [], entryPoints: ['export'], coverage: []});
  run('subskills/overdrive-review/scripts/build-architecture.mjs', 'architecture.json',
    '.overdrive/evidence/architecture-review/EXPORT/C1/index.html');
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
  for (const [mode, status, wip] of [['Roadmap', 'Draft', true], ['Design', 'In review', true],
    ['Architecture', 'Quality pending', true], ['Infrastructure as Code', 'Saved', false]]) {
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
      await inspectButtons('Design tracks', '[data-part="design-tracks"] button:visible');
      await page.getByRole('button', {name: 'Backend', exact: true}).click();
      assert.equal(await mapHeader.getByText(status, {exact: true}).isVisible(), true);
      assert.equal(await mapHeader.getByText('WIP', {exact: true}).isVisible(), true);
      await page.locator('.ov-map-edge path.ov-map-trace').first().waitFor({state: 'attached'});
    }
    if (mode === 'Infrastructure as Code') {
      await page.getByText('Load local sources', {exact: true}).click();
      await inspectButtons('Load sources', '[data-part="source-form"] button:visible');
    }
  }
  await page.getByRole('button', {name: 'Roadmap', exact: true}).click();
  await page.getByRole('button', {name: 'Flows', exact: true}).click();
  assert.equal(await mapHeader.getByText('Draft', {exact: true}).isVisible(), true);
  await inspectButtons('Flow navigation', '[data-part="flow-controls"] button:visible');
  const missing = controls.filter(({label, visibleIcon, decorativeIcon}) => !label || !visibleIcon || !decorativeIcon);
  assert.deepEqual(missing, [], `Incomplete icon + label controls ${JSON.stringify(missing)}`);
});

test('system design shows connection contracts at both endpoints and in revision comparisons', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {cwd, url, write, run} = reviewFixture(t);
  write('design.md', '# Report system');
  const design = {title: 'Report export design', summary: 'Trace requests from the API to storage.',
    sourceProof: proof(cwd, 'design.md')};
  const api = {id: 'api', name: 'Report API', summary: 'Accept report requests', checks: ['Validate filters']};
  write('design.json', {...design, backend: {nodes: [{...api, contract: {Response: '202 Accepted'}}]}});
  run('scripts/design-evidence.mjs', 'record', 'EXPORT', 'D1', 'design.json');
  const system = {
    nodes: [{...api, details: {Boundary: 'Public API', 'Failure mode': 'Queue unavailable', Recovery: 'Return a retryable error'}},
      {id: 'queue', name: 'Export queue', summary: 'Buffer work', checks: ['Retain the original filter']}],
    edges: [{from: 'api', to: 'queue', label: 'Submit export job'}],
    decisions: [{question: 'How long should jobs be retained?', owner: 'Operations', rationale: 'Longer retention costs more.'}],
  };
  write('design.json', {...design, system});
  run('scripts/design-evidence.mjs', 'record', 'EXPORT', 'D2', 'design.json');
  system.edges[0].contract = {Interface: 'export.requested.v1', Message: 'jobId: UUID\nregion: string',
    Delivery: 'At least once. Deduplicate by jobId.'};
  write('design.json', {...design, system});
  run('scripts/design-evidence.mjs', 'record', 'EXPORT', 'D3', 'design.json');

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 390, height: 850}});
  await page.goto(url + '#design');
  const button = name => page.getByRole('button', {name, exact: true});
  const workspace = page.locator('[data-part="workspace"]');
  const inspector = page.locator('[data-part="inspector"]');
  assert.equal(await button('System Design').getAttribute('aria-pressed'), 'true');
  assert.match(await inspector.innerText(), /System details.*Queue unavailable.*Return a retryable error/s);
  const dataContract = inspector.getByText('Data contract', {exact: true});
  assert.equal(await dataContract.count(), 1);
  await dataContract.click();
  assert.match(await inspector.innerText(), /Outgoing.*Submit export job.*Export queue/s);
  assert.match(await inspector.innerText(), /export\.requested\.v1.*jobId: UUID\s+region: string/s);
  await button('Flows').click();
  await page.getByLabel('Jump to step').selectOption('1');
  assert.equal(await page.locator('[data-part="flow-title"]').innerText(), 'Export queue');
  assert.match(await inspector.innerText(), /Incoming.*Submit export job.*Report API/s);
  await dataContract.click();
  assert.match(await inspector.innerText(), /Deduplicate by jobId/);
  await button('Compare').click();
  assert.match(await workspace.innerText(), /export\.requested\.v1/);

  await button('Overview').click();
  const decision = page.getByRole('button', {name: 'Review decision for How long should jobs be retained? (D3)', exact: true});
  assert.equal(await decision.isVisible(), true);
  await decision.click();
  assert.equal(await button('System Design').getAttribute('aria-pressed'), 'true');
  assert.match(await inspector.innerText(), /Longer retention costs more/);
  const history = page.locator('[data-part="history"]');
  await history.getByRole('button', {name: /D1.*In review/}).click();
  assert.equal(await button('Backend').getAttribute('aria-pressed'), 'true');
  await history.getByRole('button', {name: /D3.*In review/}).click();
  assert.equal(await button('System Design').getAttribute('aria-pressed'), 'true');
  const legacy = '.overdrive/evidence/design-review/EXPORT/D1.json';
  await page.goto(url + '#design?revision=' + encodeURIComponent(legacy) + '&track=system');
  assert.equal(await button('System Design').getAttribute('aria-pressed'), 'true');
  assert.match(await workspace.innerText(), /No system design saved for this revision/);
  await button('Backend').click();
  await button('Contract').click();
  assert.match(await inspector.innerText(), /202 Accepted/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
});

test('Changes shows staged, unstaged, renamed, and untracked paths from the saved worktree snapshot', {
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
  git('mv', 'src/old name.js', 'src/new name.js');
  git('rm', '-q', 'src/recreated.js');
  write('src/recreated.js', 'New file at the same path');
  write('src/preview.js', 'fixture body omitted from the generated review');
  write('ignored.local', 'ignored fixture');
  write('.overdrive/scratch/temporary.js', 'temporary fixture');
  run('scripts/workspace-review.mjs');

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 390, height: 850}});
  await page.goto(url);
  await page.getByRole('button', {name: 'View changes', exact: true}).click();
  const files = page.getByRole('list', {name: 'Changed files'});
  const entry = path => files.getByRole('listitem').filter({hasText: path});
  assert.equal(await files.getByRole('listitem').count(), 4);
  assert.match(await entry('src/report.js').innerText(), /Staged · Modified.*Unstaged · Modified/s);
  assert.match(await entry('src/new name.js').innerText(), /src\/old name\.js.*Staged · Renamed/s);
  assert.match(await entry('src/preview.js').innerText(), /Untracked/);
  const recreated = await entry('src/recreated.js').innerText();
  assert.match(recreated, /Staged · Deleted/);
  assert.match(recreated, /Untracked/);
  assert.doesNotMatch(await page.content(), /fixture body omitted from the generated review/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.goto(url + '#changes');
  await page.reload();
  assert.equal(await files.getByRole('listitem').count(), 4);
});

test('the Code map lists the selected candidate’s changed files and opens the mapped file', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {cwd, url, write, run} = reviewFixture(t);
  execFileSync('git', ['init', '-q', '--template='], {cwd});
  write('src/report.js', 'export const report = [];\n');
  write('src/preview.js', 'export const preview = [];\n');
  function saveCandidate(version, changes, file, task = 'EXPORT') {
    const path = '.overdrive/evidence/architecture-review/' + task + '/' + version + '/index.html';
    write('architecture.json', {task, plan: 'P1', title: 'Reports candidate', summary: 'Export code review.',
      changes, nodes: [{id: 'reports', kind: 'component', title: 'Reports', summary: 'Report generation'},
        {id: 'report', kind: 'file', component: 'reports', path: file, title: 'Report module', summary: 'Formats CSV'}],
      edges: [], entryPoints: ['report'], coverage: []});
    run('subskills/overdrive-review/scripts/build-architecture.mjs', 'architecture.json', path);
    return path;
  }
  const c1 = saveCandidate('C1', [{path: 'src/report.js', status: 'modified'}, {path: 'src/old.js', status: 'deleted'}], 'src/report.js');
  saveCandidate('C2', [{path: 'src/preview.js', status: 'added'}], 'src/preview.js');
  saveCandidate('C1', [{path: 'src/preview.js', status: 'modified'}], 'src/preview.js', 'EXPORT-ARCHIVE');
  write('unrelated.js', 'Other worktree change');
  run('scripts/workspace-review.mjs');

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 390, height: 850}});
  await page.goto(url + '#architecture?revision=' + encodeURIComponent(c1));
  const workspace = page.locator('[data-part="workspace"]');
  const history = page.locator('[data-part="history"]');
  const group = id => history.locator('details').filter({has: page.locator('summary').getByText(id, {exact: true})});
  const revisionButton = (id, revision) => group(id).getByRole('button', {name: new RegExp(revision + '.*Saved candidate')});
  assert.equal(await revisionButton('EXPORT', 'C1').isVisible(), true);
  assert.equal(await revisionButton('EXPORT-ARCHIVE', 'C1').isVisible(), false);
  const summary = workspace.locator('summary').filter({hasText: 'Changed files'});
  assert.equal(await summary.count(), 1);
  assert.match(await summary.innerText(), /1 modified.*1 deleted/s);
  await summary.click();
  const files = workspace.getByRole('list', {name: 'Candidate changed files'});
  assert.match(await files.innerText(), /src\/old\.js.*Deleted/s);
  assert.doesNotMatch(await files.innerText(), /unrelated\.js|src\/preview\.js/);
  await files.getByRole('button', {name: 'src/report.js', exact: true}).click();
  const inspector = page.locator('[data-part="inspector"]');
  assert.match(await inspector.innerText(), /Source path.*src\/report\.js.*Candidate change.*Modified/s);

  await page.getByRole('button', {name: 'Compare', exact: true}).click();
  assert.equal(await workspace.locator('.ov-diff').isVisible(), true);
  await revisionButton('EXPORT', 'C2').click();
  assert.equal(await page.getByRole('button', {name: 'Snapshot', exact: true}).getAttribute('aria-pressed'), 'true');
  assert.match(await summary.innerText(), /1 added/);
  await summary.click();
  assert.match(await files.innerText(), /src\/preview\.js.*Added/s);
  assert.doesNotMatch(await files.innerText(), /src\/report\.js/);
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
