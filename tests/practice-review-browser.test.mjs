import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../skills/spin-wizard/scripts/quality-practice.mjs', import.meta.url));
const playwrightPath = process.env.OVERDRIVE_PLAYWRIGHT_PATH;

function practice(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-practice-workspace-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  mkdirSync(join(cwd, '.overdrive'));
  const live = join(cwd, '.overdrive', 'task.json');
  writeFileSync(live, 'private live task evidence');
  const result = JSON.parse(execFileSync(process.execPath, [script], {cwd, encoding: 'utf8'}));
  t.after(() => rmSync(dirname(result.path), {recursive: true, force: true}));
  assert.ok(relative(cwd, result.path).startsWith('..'));
  assert.deepEqual(readdirSync(cwd), ['.overdrive']);
  assert.deepEqual(readdirSync(join(cwd, '.overdrive')), ['task.json']);
  assert.equal(readFileSync(live, 'utf8'), 'private live task evidence');
  return result;
}

test('Quality practice creates an offline synthetic review outside the worktree', t => {
  const {path, href} = practice(t);
  const html = readFileSync(path, 'utf8');
  assert.equal(fileURLToPath(href), path);
  assert.match(html, /Quality practice/);
  assert.doesNotMatch(html, /private live task evidence|<meta name="overdrive-live-/);
});

test('Quality practice uses the shared evidence views and distinguishes candidate drift from a roadmap amendment', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {href} = practice(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 390, height: 850}});
  page.setDefaultTimeout(5000);
  const errors = [];
  const requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => requests.push(request.url()));
  await page.goto(href);
  const lesson = page.getByRole('region', {name: 'Quality practice'});
  const inspector = page.locator('[data-part="inspector"]');
  const button = name => lesson.getByRole('button', {name, exact: true});
  const link = name => lesson.getByRole('link', {name, exact: true});
  await lesson.getByText('Case 1 of 2', {exact: true}).waitFor();
  await inspector.getByRole('heading', {name: 'C1 gate decisions'}).waitFor();
  await link('Changes in C2').click();
  const changes = page.locator('[data-part="changes"]');
  await changes.getByText('csv-filter.js', {exact: true}).click();
  assert.match(await changes.getByLabel('Unstaged diff').innerText(), /exclusiveEnd.*endOfRange/s);
  await link('Trace requirement').click();
  await page.getByRole('region', {name: 'Delivery trace'}).getByText('Include both boundary days in UTC.', {exact: true}).first().waitFor();

  await lesson.getByRole('radio', {name: 'Advance to Handoff'}).check();
  await button('Check answer').click();
  assert.match(await lesson.getByRole('status').innerText(), /checks passed for C1.*C2/s);
  assert.equal(await button('Next case').isDisabled(), true);
  await link('Compare candidates').click();
  await page.locator('[data-part="snapshot-heading"]').getByText('C1 → C2', {exact: true}).waitFor();
  await inspector.getByText('Revision field changes', {exact: true}).click();
  assert.match(await inspector.innerText(), /Checks passed for C1.*C2 needs fresh Quality checks/s);
  await lesson.getByRole('radio', {name: 'Stay at Quality and verify C2'}).check();
  await button('Check answer').click();
  await button('Next case').click();
  await lesson.getByText('Case 2 of 2', {exact: true}).waitFor();
  await lesson.getByRole('radio', {name: 'Route the change to Roadmap Review'}).check();
  await button('Check answer').click();
  assert.match(await lesson.getByRole('status').innerText(), /accepted criterion.*saved Quality stage/s);
  await button('Finish practice').click();
  await lesson.getByText('Practice complete', {exact: true}).waitFor();
  await button('Back').click();
  await lesson.getByText('Case 2 of 2', {exact: true}).waitFor();
  await button('Reset').click();
  await lesson.getByText('Case 1 of 2', {exact: true}).waitFor();
  assert.equal(await lesson.getByRole('radio', {checked: true}).count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.setViewportSize({width: 1440, height: 900});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 1440);
  assert.deepEqual(errors, []);
  assert.deepEqual(requests.filter(url => /^https?:/.test(url)), []);
});
