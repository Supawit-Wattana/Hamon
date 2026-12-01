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
  await page.locator('[data-view="compare"]').click();
  assert.match(await part('snapshot-body').innerText(), /Export all rows.*Export filtered rows/s);
  await page.locator('[data-view="flows"]').click();
  assert.equal(await part('flow-title').innerText(), 'CSV export');
  await page.locator('.ov-inspector button[data-inspector="gates"]').click();
  assert.match(await part('inspector').innerText(), /Check the export criteria/);

  await page.getByRole('button', {name: 'Infrastructure as Code', exact: true}).click();
  await page.locator('.ov-graph.is-ready').waitFor();
  assert.match(await part('snapshot-body').innerText(), /fixture_bucket\.reports/);
  await page.goto(url + '#infrastructure?revision=' + encodeURIComponent('.overdrive/evidence/infrastructure-review/reports/I1.json'));
  await page.reload();
  await page.locator('.ov-graph.is-ready').waitFor();
  assert.match(await part('snapshot-body').innerText(), /fixture_bucket\.reports/);
  assert.doesNotMatch(await page.content(), /private fixture value/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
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
  write('.overdrive/evidence/design-review/EXPORT/D1.json', {
    title: 'CSV export', summary: 'Prepare the export interaction.', sourceProof: proof(cwd, 'design.md'),
    frontend: {nodes: [designNode, resultNode].map(node => ({...node, preview: {message: 'Export ready',
      action: 'Download CSV'}})), edges: [designEdge]},
    backend: {nodes: [designNode, resultNode].map(node => ({...node, contract: {response: 'CSV content'}})),
      edges: [designEdge]},
  });
  execFileSync('git', ['init', '-q', '--template='], {cwd});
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
  for (const mode of ['Roadmap', 'Design', 'Architecture', 'Infrastructure as Code']) {
    await page.getByRole('button', {name: mode, exact: true}).click();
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
      await page.locator('.ov-map-edge path.ov-map-trace').first().waitFor({state: 'attached'});
    }
    if (mode === 'Infrastructure as Code') {
      await page.getByText('Load local sources', {exact: true}).click();
      await inspectButtons('Load sources', '[data-part="source-form"] button:visible');
    }
  }
  await page.getByRole('button', {name: 'Roadmap', exact: true}).click();
  await page.getByRole('button', {name: 'Flows', exact: true}).click();
  await inspectButtons('Flow navigation', '[data-part="flow-controls"] button:visible');
  const missing = controls.filter(({label, visibleIcon, decorativeIcon}) => !label || !visibleIcon || !decorativeIcon);
  assert.deepEqual(missing, [], `Incomplete icon + label controls ${JSON.stringify(missing)}`);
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
