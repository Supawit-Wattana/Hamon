import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { loadReviewPage } from '../skills/spin-review/scripts/review-page.mjs';

const playwrightPath = process.env.OVERDRIVE_PLAYWRIGHT_PATH;
const skip = !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium';

async function openReview(t, data, presentation = {}) {
  const root = mkdtempSync(join(tmpdir(), 'hamon-delivery-comparison-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const render = await loadReviewPage();
  const path = join(root, 'review.html');
  writeFileSync(path, render(data, presentation));
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true});
  page.setDefaultTimeout(7000);
  return {page, url: pathToFileURL(path).href};
}

test('Compare preserves prepared positions and reserves space for removed tasks', {skip}, async t => {
  const task = (id, summary, dependencies = []) =>
    ({id, name: id, summary, state: 'Draft', checks: [], dependencies});
  const common = {group: 'Reports', status: 'Draft', fields: {}, review: {decisions: []}};
  const current = {...common, id: 'R2', nodes: [
    task('Export', 'Start the export'), task('Validate', 'Check the export', ['Export']),
  ]};
  const baseline = {...common, id: 'R1', nodes: [
    task('Export', 'Start the export'), task('Archive', 'Save the original report format', ['Export']),
  ]};
  const empty = {...common, id: 'R3', nodes: []};
  const layout = {
    key: 'test-layout',
    digest: 'test-digest',
    width: 700,
    height: 390,
    nodes: [
      {id: 'Export', x: 60, y: 88, width: 208, height: 144},
      {id: 'Validate', x: 405, y: 95, width: 208, height: 144},
    ],
    edges: [
      {id: '["Export","Validate","Prerequisite for","dependency"]:0',
        from: 'Export', to: 'Validate', path: 'M 268 160 H 405'},
    ],
  };
  const {page, url} = await openReview(t, {roadmap: [empty, current, baseline]}, {
    schemaVersion: 1, digests: {'roadmap:R2': layout.digest}, layouts: {'roadmap:R2': layout},
  });
  await page.goto(url + '#roadmap?revision=R2&node=Export');
  const graph = page.locator('[data-part="snapshot-body"]');
  const position = id => graph.locator('[data-map-card="' + id + '"]').evaluate(card => ({
    x: card.offsetLeft, y: card.offsetTop,
  }));
  await graph.locator('[data-map-card="Export"]').waitFor();
  assert.deepEqual(await position('Export'), {x: 60, y: 88});
  await page.getByRole('button', {name: 'Compare', exact: true}).click();
  assert.deepEqual(await position('Export'), {x: 60, y: 88});
  assert.deepEqual(await position('Validate'), {x: 405, y: 95});
  assert.ok((await position('Archive')).y >= layout.height);
  assert.equal(await graph.locator('.ov-map-edge[data-change="deleted"]').count(), 1);
  await page.getByRole('button', {name: 'Fit map', exact: true}).click();
  await graph.locator('[data-map-card="Archive"][data-change="deleted"]').click();
  assert.match(await page.locator('[data-part="inspector"]').innerText(),
    /Deleted.*Only in the baseline revision.*Save the original report format/s);

  await page.goto(url + '#roadmap?revision=R3&compare=R2');
  await graph.locator('[data-map-card="Export"][data-change="deleted"]').waitFor();
  assert.deepEqual(await position('Export'), {x: 60, y: 88});
  assert.deepEqual(await position('Validate'), {x: 405, y: 95});
});

test('session-local infrastructure imports survive leaving the map', {skip}, async t => {
  const {page, url} = await openReview(t, {});
  await page.goto(url + '#infrastructure');
  await page.getByText('Load local sources', {exact: true}).click();
  await page.getByLabel('Stack and environment').fill('reports / staging');
  await page.getByLabel('IaC AST JSON').setInputFiles({
    name: 'resources.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({resources: [{address: 'fixture_bucket.reports'}]})),
  });
  await page.getByRole('button', {name: 'Load snapshot', exact: true}).click();
  const imported = page.locator('[data-part="snapshot-heading"]').getByText('LOCAL-1', {exact: true});
  await imported.waitFor();
  await page.getByRole('button', {name: 'Overview', exact: true}).click();
  await page.getByRole('button', {name: 'Delivery', exact: true}).click();
  await imported.waitFor();
  assert.equal(await page.getByText('Local import · Session only', {exact: true}).count(), 1);
  assert.equal(await page.locator('[data-map-card="fixture_bucket.reports"]').count(), 1);
});

test('an incomplete prepared layout falls back without hiding its task cards or edges', {skip}, async t => {
  const {page, url} = await openReview(t, {roadmap: [{
    id: 'R1', status: 'Draft', nodes: [
      {id: 'Export', name: 'Export', dependencies: []},
      {id: 'Archive', name: 'Archive', dependencies: ['Export']},
    ],
  }]}, {
    schemaVersion: 1, digests: {'roadmap:R1': 'incomplete'},
    layouts: {'roadmap:R1': {digest: 'incomplete', width: 320, height: 240, edges: [],
      nodes: [{id: 'Export', x: 20, y: 20, width: 208, height: 144}]}},
  });
  await page.goto(url + '#roadmap?revision=R1');
  await page.locator('[data-map-card="Export"]').waitFor();
  assert.equal(await page.locator('[data-map-card="Archive"]').count(), 1);
  assert.equal(await page.locator('.ov-map-edge').count(), 1);
});
