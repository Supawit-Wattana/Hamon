import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { proof } from '../skills/overdrive/scripts/evidence.mjs';

const packageRoot = new URL('../skills/overdrive/', import.meta.url);
const playwrightPath = process.env.OVERDRIVE_PLAYWRIGHT_PATH;

test('Overview scrolls its review queue horizontally and keeps independent pages for decisions and issues', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-overview-browser-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  const write = (path, data) => writeFileSync(join(cwd, path), typeof data === 'string' ? data : JSON.stringify(data));
  const run = (file, ...args) => execFileSync(process.execPath, [fileURLToPath(new URL(file, packageRoot)), ...args], {cwd});
  const rule = {title: 'Review export', applies: 'Reports', pass: 'Reviewed', evidence: 'Review record',
    decider: 'Reviewer', onFail: 'Revise'};
  const tasks = Array.from({length: 7}, (_, index) => ({
    id: 'REPORT-' + (index + 1), title: 'Blocked report ' + (index + 1), summary: 'Export filtered rows',
    status: 'blocked', owner: 'Delivery', priority: 'normal', dependencies: [], acceptance: [],
  }));
  write('requirements.md', '# Export requirements');
  write('roadmap.json', {title: 'Reports', version: 'R1', summary: 'Export filtered rows',
    source: 'requirements.md', sourceProof: proof(cwd, 'requirements.md'), state: 'proposed',
    scope: {in: ['CSV export'], out: []},
    git: {endpoint: 'Local commit', state: 'proposed'}, gates: {approve: [rule], quality: [rule]}, tasks,
    decisions: tasks.map((task, index) => ({
      title: 'Decision ' + (index + 1), question: 'Which export behavior for report ' + (index + 1) + '?',
      owner: 'Reviewer', tasks: [task.id],
    }))});
  run('subskills/overdrive-review/scripts/build-roadmap.mjs', 'roadmap.json',
    '.overdrive/evidence/roadmap-review/reports/R1/index.html');
  write('plan.json', {format_version: '1.2', applyable: false, complete: false, resource_changes: []});
  for (const stack of ['reports-east', 'reports-west', 'reports-staging']) {
    run('scripts/infrastructure-evidence.mjs', '--stack', stack, '--revision', 'I1', '--plan', 'plan.json');
  }

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 390, height: 800}});
  page.setDefaultTimeout(5000);
  await page.goto(pathToFileURL(join(cwd, '.overdrive/review/index.html')).href);
  const queue = page.getByRole('region', {name: 'Needs review', exact: true});
  assert.equal(await queue.locator('article').count(), 4);
  assert.equal(await queue.evaluate(node => getComputedStyle(node).overflowX), 'auto');
  assert.ok(await queue.evaluate(node => node.scrollWidth > node.clientWidth));
  assert.ok(await queue.evaluate(node => node.scrollHeight === node.clientHeight));
  await queue.getByRole('button', {name: /Review plan/}).last().focus();
  assert.ok(await queue.evaluate(node => node.scrollLeft > 0));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);

  const decisions = page.getByRole('region', {name: 'Decisions', exact: true});
  const issues = page.getByRole('region', {name: 'Issues', exact: true});
  const decisionCount = () => decisions.getByRole('status').innerText();
  const issueCount = () => issues.getByRole('status').innerText();
  const nextDecision = decisions.getByRole('button', {name: 'Next decisions page'});
  const previousDecision = decisions.getByRole('button', {name: 'Previous decisions page'});
  const nextIssue = issues.getByRole('button', {name: 'Next issues page'});
  assert.equal(await decisionCount(), '1–3 of 7');
  assert.equal(await issueCount(), '1–3 of 10');
  assert.equal(await previousDecision.isDisabled(), true);
  await nextDecision.click();
  assert.equal(await decisionCount(), '4–6 of 7');
  assert.equal(await issueCount(), '1–3 of 10');
  assert.equal(await decisions.getByRole('heading', {name: 'Which export behavior for report 4?'}).count(), 1);
  await nextIssue.click();
  assert.equal(await issueCount(), '4–6 of 10');
  assert.equal(await decisionCount(), '4–6 of 7');
  await nextDecision.click();
  assert.equal(await decisionCount(), '7 of 7');
  assert.equal(await nextDecision.isDisabled(), true);
  await issues.getByRole('button', {name: /^Open task for Blocked report 4/}).click();
  await page.getByRole('navigation', {name: 'Review navigation'}).getByRole('button', {name: 'Overview'}).click();
  assert.equal(await decisionCount(), '7 of 7');
  assert.equal(await issueCount(), '4–6 of 10');
  await previousDecision.click();
  assert.equal(await decisionCount(), '4–6 of 7');

  const theme = page.getByRole('button', {name: 'Theme', exact: true});
  const themeChoices = page.getByRole('group', {name: 'Color theme'});
  await theme.click();
  assert.equal(await themeChoices.getByRole('radio', {name: 'System default'}).isChecked(), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await themeChoices.getByText('Dark', {exact: true}).click();
  await page.reload();
  assert.equal(await theme.getAttribute('title'), 'Theme · Dark');
  assert.ok((await theme.boundingBox()).width <= 52);
  await theme.click();
  assert.equal(await themeChoices.getByRole('radio', {name: 'Dark'}).isChecked(), true);
});
