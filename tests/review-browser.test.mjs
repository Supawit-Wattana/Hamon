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

function reviewFixture(t) {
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
    write('roadmap.json', {title: 'Reports', version, summary, source, sourceProof: proof(cwd, source),
      scope: {in: ['Export'], out: []}, state: 'proposed', git: {endpoint: 'Local commit', state: 'proposed'},
      gates: {approve: [rule], quality: [rule]}, decisions: [], tasks: [{id: 'EXPORT', title: 'CSV export',
        summary, status: 'ready', owner: 'Delivery', priority: 'normal', dependencies: [], acceptance: [summary]}]});
    run('subskills/overdrive-review/scripts/build-roadmap.mjs', 'roadmap.json', `${head}/${version}/index.html`);
  }
  return {url: pathToFileURL(join(cwd, '.overdrive/review/index.html')).href, write, run};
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
  assert.match(await part('snapshot-body').innerText(), /fixture_bucket\.reports/);
  await page.goto(url + '#infrastructure?revision=' + encodeURIComponent('.overdrive/evidence/infrastructure-review/reports/I1.json'));
  await page.reload();
  assert.match(await part('snapshot-body').innerText(), /fixture_bucket\.reports/);
  assert.doesNotMatch(await page.content(), /private fixture value/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  assert.deepEqual(errors, []);
});
