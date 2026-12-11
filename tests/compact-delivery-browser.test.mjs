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
const revision = {group: 'Reports', label: 'Reports', status: 'Draft', kind: 'neutral', fields: {}};
const roadmap = [
  {...revision, id: 'R2', nodes: [
    {id: 'Export', name: 'Export', checks: ['Write a CSV'], dependencies: []},
    {id: 'Verify', name: 'Verify', checks: ['Read exported rows'], dependencies: ['Export']},
    {id: 'Archive', name: 'Archive', dependencies: ['Verify']},
  ]},
  {...revision, id: 'R1', nodes: [{id: 'Export', name: 'Export', dependencies: []}]},
];
const plan = [
  {...revision, id: 'P2', body: '## Export\n\nWrite a CSV.\n\n## Verify\n\nRead exported rows.',
    fields: {'Plan text': '## Export\n\nWrite a CSV.'}},
  {...revision, id: 'P1', body: '## Export\n\nWrite a report.',
    fields: {'Plan text': '## Export\n\nWrite a report.'}},
];

async function openReview(t, options = {}, projection = {roadmap, plan}) {
  const root = mkdtempSync(join(tmpdir(), 'compact-delivery-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const path = join(root, 'review.html');
  writeFileSync(path, (await loadReviewPage())(projection));
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 1280, height: 720}, ...options});
  page.setDefaultTimeout(2500);
  return {page, url: pathToFileURL(path).href};
}

test('the desktop map and its controls fit inside the visible workspace', {skip}, async t => {
  const {page, url} = await openReview(t);
  await page.goto(url + '#roadmap?revision=R2');
  for (const [width, height] of [[1280, 720], [1390, 834]]) {
    await page.setViewportSize({width, height});
    const bounds = await page.evaluate(() => {
      const rect = selector => {
        const {top, bottom, height} = document.querySelector(selector).getBoundingClientRect();
        return {top, bottom, height};
      };
      return {
        panel: rect('[data-part="workspace"]'),
        map: rect('.ov-map-viewport'),
        tools: rect('[data-part="map-tools"]'),
        caption: rect('[data-part="caption"]'),
      };
    });
    assert.ok(bounds.map.height >= 208, JSON.stringify({width, height, ...bounds}));
    assert.ok(bounds.panel.bottom <= height && bounds.tools.top >= bounds.panel.top &&
      bounds.map.bottom <= bounds.caption.top && bounds.caption.bottom <= bounds.panel.bottom,
      JSON.stringify({width, height, ...bounds}));
  }
});

test('history, details and focus preserve the selected card, camera and flow step', {skip}, async t => {
  const {page, url} = await openReview(t);
  await page.goto(url + '#roadmap?revision=R2');
  const graph = page.locator('.ov-graph');
  const originalGraph = await graph.elementHandle();
  await page.getByRole('button', {name: 'Flows', exact: true}).click();
  await page.getByRole('button', {name: 'Next', exact: true}).click();
  await page.getByRole('button', {name: 'Zoom in', exact: true}).click();
  const camera = await graph.getAttribute('style');
  const history = page.locator('[data-part="history-panel"]');
  const details = page.locator('[data-part="inspector-panel"]');
  const historyControl = page.getByRole('button', {name: /^History/});
  const detailsControl = page.getByRole('button', {name: 'Details', exact: true});
  const focus = page.getByRole('button', {name: 'Focus content', exact: true});
  assert.equal(await historyControl.count(), 1, 'History can be toggled independently');
  await historyControl.click();
  assert.equal(await history.isVisible(), false);
  await detailsControl.click();
  assert.equal(await details.isVisible(), false);
  await detailsControl.click();
  assert.equal(await details.isVisible(), true);
  await focus.click();
  assert.equal(await details.isVisible(), false);
  assert.equal(await history.isVisible(), false);
  await focus.click();
  await historyControl.click();
  assert.equal(await details.isVisible(), true);
  assert.equal(await history.isVisible(), true);
  assert.equal(await graph.evaluate((element, original) => element === original, originalGraph), true);
  assert.equal(await page.locator('[data-part="snapshot-heading"]').innerText(), 'R2');
  assert.equal(await page.locator('[data-map-card="Verify"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-part="flow-progress"]').innerText(), 'Step 2 of 3');
  assert.equal(await graph.getAttribute('style'), camera);

  await detailsControl.click();
  await page.locator('[data-map-card="Verify"]').click();
  assert.equal(await details.isVisible(), true, 'A selected map card reopens details');
  await historyControl.click();
  await page.getByRole('button', {name: 'Overview', exact: true}).click();
  await page.getByRole('button', {name: 'Delivery', exact: true}).click();
  assert.equal(await history.isVisible(), false);
  assert.equal(await page.locator('[data-part="flow-progress"]').innerText(), 'Step 2 of 3');
});

test('reentering a map preserves a manually panned camera and changing the flow reveals its next card', {skip}, async t => {
  const {page, url} = await openReview(t);
  await page.goto(url + '#roadmap');
  const viewport = page.locator('.ov-map-viewport');
  const graph = page.locator('.ov-graph');
  const selected = page.locator('[data-map-card][aria-pressed="true"]');
  const offscreen = async card => (await card.boundingBox()).x + (await card.boundingBox()).width < (await viewport.boundingBox()).x;
  await viewport.focus();
  for (let i = 0; i < 26; i++) await viewport.press('ArrowRight');
  assert.equal(await offscreen(selected), true);
  const manual = await graph.getAttribute('style');
  await page.getByRole('button', {name: 'Overview', exact: true}).click();
  await page.getByRole('button', {name: 'Delivery', exact: true}).click();
  assert.equal(await graph.getAttribute('style'), manual);
  assert.equal(await offscreen(selected), true);

  await page.getByRole('button', {name: 'Flows', exact: true}).click();
  for (let i = 0; i < 26; i++) await viewport.press('ArrowRight');
  assert.equal(await offscreen(page.locator('[data-map-card="Verify"]')), true);
  await page.getByRole('button', {name: 'Next', exact: true}).click();
  const card = await page.locator('[data-map-card="Verify"][aria-pressed="true"]').boundingBox();
  const frame = await viewport.boundingBox();
  assert.ok(card.x >= frame.x && card.x + card.width <= frame.x + frame.width &&
    card.y >= frame.y && card.y + card.height <= frame.y + frame.height);
});

test('exact revision Back and Forward preserve flow progress while explicit hash terms select a card', {skip}, async t => {
  const {page, url} = await openReview(t);
  await page.goto(url + '#roadmap?revision=R2');
  await page.getByRole('button', {name: 'Flows', exact: true}).click();
  await page.getByRole('button', {name: 'Next', exact: true}).click();
  const checkFlow = async () => {
    assert.equal(await page.locator('[data-part="snapshot-heading"]').innerText(), 'R2');
    assert.deepEqual(await page.locator('[data-part="flow-progress"]').allTextContents(), ['Step 2 of 3']);
    assert.equal(await page.locator('[data-map-card="Verify"]').getAttribute('aria-pressed'), 'true');
  };
  await page.getByRole('button', {name: 'Overview', exact: true}).click();
  await page.goBack();
  await checkFlow();
  await page.goForward();
  await page.getByRole('button', {name: 'Overview', exact: true, pressed: true}).waitFor();
  await page.goBack();
  await checkFlow();
  await page.evaluate(() => { location.hash = '#roadmap?revision=R2&node=Archive&inspector=details'; });
  await page.locator('[data-map-card="Archive"][aria-pressed="true"]').waitFor();
  assert.equal(await page.locator('[data-part="flow-progress"]').count(), 0);
});

test('narrow delivery starts with collapsed history and can switch exact revisions', {skip}, async t => {
  const {page, url} = await openReview(t, {viewport: {width: 390, height: 844}, hasTouch: true});
  await page.goto(url + '#roadmap?revision=R2');
  const history = page.locator('[data-part="history-panel"]');
  assert.equal(await history.isVisible(), false, 'The content starts above the collapsed revision history');
  const control = page.getByRole('button', {name: /^History.*Current revision.*R2/});
  await control.click();
  assert.equal(await history.isVisible(), true);
  await history.getByRole('button', {name: /R1/}).click();
  assert.equal(await page.locator('[data-part="snapshot-heading"]').innerText(), 'R1');
  assert.equal(await page.getByRole('button', {name: /^History.*Current revision.*R1/}).count(), 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
});

test('Plan Document, Contents, Source and Compare expose only reading controls', {skip}, async t => {
  const {page, url} = await openReview(t);
  await page.goto(url + '#plan?revision=P2');
  const workspace = page.locator('[data-part="workspace"]');
  const assertReadingControls = async () => {
    assert.equal(await workspace.getByRole('button', {name: /fit map|zoom|flows/i}).count(), 0);
    assert.equal(await workspace.getByRole('group', {name: 'Map change counts'}).count(), 0);
    assert.equal(await workspace.locator('[data-map-zoom], [data-map-card], .ov-layout-notice').count(), 0);
  };
  assert.match(await workspace.locator('article').innerText(), /Write a CSV/);
  await assertReadingControls();
  const contents = workspace.getByRole('button', {name: 'Contents', exact: true});
  assert.equal(await contents.count(), 1, 'Document has a Contents control');
  await contents.click();
  await workspace.getByRole('navigation', {name: 'Plan contents'}).getByRole('button', {name: 'Verify'}).click();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Verify');
  await assertReadingControls();
  await workspace.getByRole('button', {name: 'Source', exact: true}).click();
  assert.match(await workspace.locator('pre').innerText(), /## Export/);
  await assertReadingControls();
  await workspace.getByRole('button', {name: 'Compare', exact: true}).click();
  assert.match(await workspace.locator('[data-part="snapshot-body"]').innerText(), /Write a report.*Write a CSV/s);
  await assertReadingControls();
});

test('long Plan panes restore per-revision Document, Source and Compare reading positions', {skip}, async t => {
  const longPlan = ['P2', 'P1', 'P0'].map(id => {
    const body = Array.from({length: 80}, (_, i) =>
      `## Section ${i + 1}\n\nValidate the written report against the documented ${id} contract.\n`).join('\n');
    return {...revision, id, body, fields: {'Plan text': body, Readiness: id}};
  });
  const {page, url} = await openReview(t, {viewport: {width: 1390, height: 834}}, {plan: longPlan});
  await page.goto(url + '#plan?revision=P2&inspector=details');
  const pane = page.locator('.ov-plan-snapshot');
  const nav = page.getByRole('navigation', {name: 'Review navigation'});
  const view = name => page.getByRole('button', {name, exact: true});
  const scroll = () => pane.evaluate(element => element.scrollTop);
  const readAt = async offset => {
    await pane.evaluate((element, top) => {element.scrollTop = top;}, offset);
    assert.equal(await scroll(), offset);
  };
  const overview = () => nav.getByRole('button', {name: 'Overview', exact: true}).click();
  await pane.getByRole('heading', {name: 'Section 80'}).waitFor();
  assert.equal(await scroll(), 0);
  await readAt(375);
  await overview();
  await page.goBack();
  await pane.getByRole('heading', {name: 'Section 80'}).waitFor();
  assert.equal(await scroll(), 375);
  await page.goForward();
  await nav.getByRole('button', {name: 'Overview', exact: true, pressed: true}).waitFor();
  await page.goBack();
  assert.equal(await scroll(), 375);

  await view('Source').click();
  await pane.locator('pre').waitFor();
  assert.equal(await scroll(), 0);
  await readAt(240);
  await overview();
  await page.goBack();
  await pane.locator('pre').waitFor();
  assert.equal(await scroll(), 240);

  await view('Compare').click();
  const compareBase = page.getByLabel('Compare with');
  await compareBase.waitFor();
  await readAt(515);
  await compareBase.selectOption('P0');
  assert.equal(await scroll(), 0);
  await readAt(190);
  await overview();
  await page.goBack();
  await compareBase.waitFor();
  assert.equal(await compareBase.inputValue(), 'P0');
  assert.equal(await scroll(), 190);
  await compareBase.selectOption('P1');
  assert.equal(await scroll(), 515);
  const changedField = page.locator('[data-part="inspector"]').getByRole('button', {name: 'Plan text', exact: true});
  await changedField.click();
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-comparison-field')), 'Plan text');

  await view('Document').click();
  assert.equal(await scroll(), 375);
  await view('Contents').click();
  assert.equal(await scroll(), 0);
  await page.getByRole('navigation', {name: 'Plan contents'}).getByRole('button', {name: 'Section 50', exact: true}).click();
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Section 50');
  assert.ok(await scroll() > 375);

  await page.locator('[data-part="history-panel"]').getByRole('button', {name: /P1/}).click();
  assert.equal(await page.locator('[data-part="snapshot-heading"]').innerText(), 'P1');
  assert.equal(await scroll(), 0);
});
