import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {loadReviewPage} from '../skills/spin-review/scripts/review-page.mjs';
import {prepareReviewLayouts,closeLayoutWorker} from '../skills/spin-review/scripts/review-layout.mjs';
const skip=!process.env.OVERDRIVE_PLAYWRIGHT_PATH&&'set OVERDRIVE_PLAYWRIGHT_PATH';after(()=>closeLayoutWorker());
for (const width of [320, 390, 480, 1390]) {
 test(`late layout and Apply preserve the selected card's screen position at ${width}px`, {skip}, async t => {
  const root = mkdtempSync(join(tmpdir(), 'compact-layout-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const artifact = {id: 'R1', version: 'R1', label: 'Reports', group: 'reports', status: 'Draft', nodes: [
   {id: 'A', name: 'Input', summary: 'Read input', checks: [], dependencies: []},
   {id: 'B', name: 'Export', summary: 'Build report', checks: [], dependencies: ['A']},
  ], fields: {}, review: {decisions: []}};
  const data = {roadmap: [artifact], central: {actions: [], decisions: [], version: 'stable'}};
  const prepared = await prepareReviewLayouts(root, data);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const render = await loadReviewPage({live: {route: '/', token: 'a'.repeat(64)}});
  const html = render(data, {...prepared, layouts: {}});
  const server = createServer(async (req, res) => {
   if (req.url.startsWith('/layout.json')) {
    await gate;
    res.writeHead(200, {'Content-Type': 'application/json'}).end(JSON.stringify({layout: prepared.layouts['roadmap:R1']}));
   } else if (req.url.startsWith('/state.json')) res.writeHead(204).end();
   else res.writeHead(200, {'Content-Type': 'text/html'}).end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const {chromium} = createRequire(import.meta.url)(process.env.OVERDRIVE_PLAYWRIGHT_PATH);
  const browser = await chromium.launch();
  t.after(async () => { release(); await browser.close(); await new Promise(resolve => server.close(resolve)); });
  const page = await browser.newPage({viewport: {width, height: 834}, hasTouch: width < 500});
  page.setDefaultTimeout(4000);
  await page.goto('http://127.0.0.1:' + server.address().port + '/#roadmap');
  await page.getByText('Preparing map…', {exact: true}).waitFor();
  const card = page.locator('[data-map-card="B"]');
  await card.focus();
  await card.press('Enter');
  await page.locator('.ov-map-viewport').press('ArrowRight');
  const position = () => card.evaluate(element => {
   const {x, y, width, height} = element.getBoundingClientRect();
   return {x: x + width / 2, y: y + height / 2, width, scroll: element.closest('main').scrollTop};
  });
  const loading = await position();
  const graph = page.locator('.ov-graph');
  const transform = await graph.getAttribute('style');
  release();
  const apply = page.getByRole('button', {name: 'Apply prepared layout', exact: true});
  await apply.waitFor();
  const ready = await position();
  assert.equal(await graph.getAttribute('style'), transform);
  await apply.click();
  const applied = await position();
  for (const phase of [ready, applied]) {
   assert.ok(Math.abs(loading.x - phase.x) < 2 && Math.abs(loading.y - phase.y) < 2 &&
    Math.abs(loading.width - phase.width) < 1 && loading.scroll === phase.scroll,
   JSON.stringify({loading, ready, applied}));
  }
  assert.equal(await page.locator('[data-map-card][aria-pressed="true"]').getAttribute('data-map-card'), 'B');
  assert.equal(await page.locator('[data-map-card]').count(), 2);
  assert.equal(await page.locator('.ov-map-edge').count(), 1);
  assert.equal(await apply.count(), 0);
  if (width < 500) {
   assert.ok((await page.locator('summary[aria-label="Live review status"]').boundingBox()).height >= 44);
  }
 });
}

for (const target of ['selected revision', 'comparison baseline']) {
 test(`a new digest of the ${target} replaces old geometry and pending Apply`, {skip, timeout: 18000}, async t => {
  const artifact = {id: 'R1', version: 'R1', label: 'Reports', group: 'reports', status: 'Draft',
   nodes: [{id: 'A', name: 'Input', checks: [], dependencies: []}], fields: {}, review: {decisions: []}};
  const comparing = target === 'comparison baseline';
  const roadmap = comparing ? [{...artifact, id: 'R2', version: 'R2', nodes: []}, artifact] : [artifact];
  const digests = ['a', 'b', 'c'].map(value => value.repeat(64));
  const replies = new Map();
  for (const digest of digests) {
   let request, finish;
   const requested = new Promise(resolve => { request = resolve; });
   const response = new Promise(resolve => { finish = resolve; });
   replies.set(digest, {request, requested, finish, response});
  }
  let index = 0;
  const render = await loadReviewPage({live: {route: '/', token: 'a'.repeat(64)}});
  const html = render({roadmap, central: {version: 'v0'}}, {
   digests: {'roadmap:R1': digests[0], ...(comparing ? {'roadmap:R2': 'd'.repeat(64)} : {})},
  });
  const json = (res, body) => res.writeHead(200, {'Content-Type': 'application/json'}).end(JSON.stringify(body));
  const server = createServer(async (req, res) => {
   const url = new URL(req.url, 'http://localhost');
   const digest = url.searchParams.get('digest');
   if (url.pathname === '/layout.json') {
    const reply = replies.get(digest);
    if (!reply) return res.writeHead(404).end();
    reply.request();
    const offset = await reply.response;
    if (offset === undefined) return res.writeHead(503).end();
    return json(res, {layout: {digest, width: offset + 208, height: 144,
     nodes: [{id: 'A', x: offset, y: 0, width: 208, height: 144}], edges: []}});
   }
   if (url.pathname === '/detail.json') {
    const item = roadmap.find(item => item.id === url.searchParams.get('id'));
    return json(res, {digest, artifact: item.id === artifact.id ? {...item, note: 'Revision evidence ' + index} : item});
   }
   if (url.pathname === '/state.json') {
    const version = 'v' + index;
    if (!index || url.searchParams.get('version') === version) return res.writeHead(204).end();
    return json(res, {version, indexed: true, snapshot: {roadmap: roadmap.map(item => ({id: item.id,
     digest: item.id === artifact.id ? digests[index] : 'd'.repeat(64)}))}});
   }
   res.writeHead(200, {'Content-Type': 'text/html'}).end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
   for (const reply of replies.values()) reply.finish();
   server.closeAllConnections();
   await new Promise(resolve => server.close(resolve));
  });
  const {chromium} = createRequire(import.meta.url)(process.env.OVERDRIVE_PLAYWRIGHT_PATH);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 1390, height: 834}});
  page.setDefaultTimeout(3500);
  await page.goto('http://127.0.0.1:' + server.address().port + '/' +
   (comparing ? '#roadmap?revision=R2&compare=R1' : '#roadmap?revision=R1'));
  const card = page.locator('[data-map-card="A"]');
  const initialX = await card.evaluate(element => element.style.left);
  const preparing = page.getByText('Preparing map…', {exact: true});
  const apply = page.getByRole('button', {name: 'Apply prepared layout'});
  const graph = page.locator('.ov-graph');
  const viewport = page.locator('.ov-map-viewport');
  await viewport.press('ArrowRight');
  const manual = await graph.getAttribute('style');
  replies.get(digests[0]).finish(140);
  await apply.waitFor();
  const refresh = async next => {
   index = next;
   await page.evaluate(() => window.dispatchEvent(new Event('focus')));
   await replies.get(digests[index]).requested;
  };

  await refresh(1);
  assert.deepEqual({preparing: await preparing.isVisible(), pendingApply: await apply.isVisible(),
   reusedCamera: await graph.getAttribute('style') === manual},
  {preparing: true, pendingApply: false, reusedCamera: false});
  assert.equal(await card.evaluate(element => element.style.left), initialX);
  replies.get(digests[1]).finish(340);
  await card.and(page.locator('[style*="left: 340px"]')).waitFor();

  await refresh(2);
  await preparing.waitFor();
  assert.equal(await card.evaluate(element => element.style.left), initialX);
  assert.equal(await apply.count(), 0);
  replies.get(digests[2]).finish();
  await page.getByText('Prepared layout unavailable.', {exact: false}).waitFor();
  assert.equal(await card.evaluate(element => element.style.left), initialX);
  assert.equal(await apply.count(), 0);
 });
}
