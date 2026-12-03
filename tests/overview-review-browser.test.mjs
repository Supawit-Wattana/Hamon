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
    revisionDate: '2026-11-30', scope: {in: ['CSV export'], out: []},
    git: {endpoint: 'Local commit', state: 'proposed'}, gates: {approve: [rule], quality: [rule]}, tasks,
    decisions: tasks.map((task, index) => ({
      title: 'Decision ' + (index + 1), question: 'Which export behavior for report ' + (index + 1) + '?',
      owner: 'Reviewer', tasks: [task.id],
      ...(index === 0 ? {impact: 'A long review note should scroll inside its column. '.repeat(105)} : {}),
    }))});
  run('subskills/overdrive-review/scripts/build-roadmap.mjs', 'roadmap.json',
    '.overdrive/evidence/roadmap-review/reports/R1/index.html');
  write('other-roadmap.json', {title: 'Other reports', summary: 'Secondary export', version: 'R1',
    source: 'requirements.md', sourceProof: proof(cwd, 'requirements.md'), state: 'proposed',
    revisionDate: '2026-11-29', scope: {in: ['Secondary export'], out: []},
    git: {endpoint: 'Local commit', state: 'proposed'}, gates: {approve: [rule], quality: [rule]},
    tasks: [{...tasks[0], status: 'ready', acceptance: ['Export secondary reports']}],
    decisions: [{title: 'Secondary format', question: 'Which format for secondary exports?',
      owner: 'Other reviewer', tasks: [tasks[0].id]}]});
  run('subskills/overdrive-review/scripts/build-roadmap.mjs', 'other-roadmap.json',
    '.overdrive/evidence/roadmap-review/other-reports/R1/index.html');
  const ready = {title: 'Ready reports', summary: 'Export daily reports', version: 'R1', state: 'proposed',
    scope: {in: ['Daily report export'], out: []}, git: {endpoint: 'Local commit', state: 'proposed'},
    gates: {approve: [rule], quality: [rule]}, decisions: [], tasks: [{...tasks[0], id: 'DAILY-REPORT',
      title: 'Daily report', status: 'ready', acceptance: ['Export daily reports']}]};
  write('ready.md', '# Daily export\n\n```overdrive-roadmap\n' + JSON.stringify(ready) + '\n```\n');
  write('ready.json', {sourceProof: proof(cwd, 'ready.md')});
  run('subskills/overdrive-review/scripts/build-roadmap.mjs', 'ready.json',
    '.overdrive/evidence/roadmap-review/ready-reports/R1/index.html');
  write('plan.json', {format_version: '1.2', applyable: false, complete: false, resource_changes: []});
  for (const stack of ['reports-east', 'reports-west', 'reports-staging']) {
    run('scripts/infrastructure-evidence.mjs', '--stack', stack, '--revision', 'I1', '--plan', 'plan.json');
  }

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 390, height: 800}});
  page.setDefaultTimeout(5000);
  const url = pathToFileURL(join(cwd, '.overdrive/review/index.html')).href;
  const navigation = page.getByRole('navigation', {name: 'Review navigation'});
  const overview = navigation.getByRole('button', {name: 'Overview'});
  await page.goto(url);
  assert.equal(await overview.getAttribute('aria-pressed'), 'true');
  await page.goto(url + '#roadmap');
  assert.equal(await navigation.getByRole('button', {name: 'Roadmap'}).getAttribute('aria-pressed'), 'true');
  await overview.click();
  assert.equal(await page.evaluate(() => location.hash), '#overview');
  await page.reload();
  assert.equal(await overview.getAttribute('aria-pressed'), 'true');
  const queue = page.getByRole('region', {name: 'Needs review', exact: true});
  assert.equal(await queue.locator('article').count(), 4);
  assert.equal(await queue.getByRole('button', {name: /Review roadmap/}).count(), 1);
  assert.match(await queue.innerText(), /Ready reports/);
  assert.doesNotMatch(await queue.innerText(), /Other reports|Blocked report/);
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
  assert.equal(await decisionCount(), '1–3 of 8');
  assert.equal(await issueCount(), '1–3 of 10');
  await page.setViewportSize({width: 1390, height: 640});
  const panel = page.locator('.ov-open-columns');
  const layout = await panel.evaluate(node => {
    const viewport = node.closest('main');
    const groups = [...node.querySelectorAll('section')];
    const rows = groups[0].querySelector('h3').nextElementSibling;
    return {
      height: node.clientHeight, available: viewport.clientHeight,
      width: node.clientWidth, contentWidth: node.scrollWidth,
      rowsHeight: rows.clientHeight, rowsContentHeight: rows.scrollHeight, overflow: getComputedStyle(rows).overflowY,
      footerBottoms: groups.map(group => group.querySelector('footer').getBoundingClientRect().bottom),
    };
  });
  assert.ok(layout.height < layout.available);
  assert.equal(layout.width, layout.contentWidth);
  assert.ok(layout.rowsContentHeight > layout.rowsHeight, JSON.stringify(layout));
  assert.equal(layout.overflow, 'auto');
  assert.equal(layout.footerBottoms[0], layout.footerBottoms[1]);
  await page.setViewportSize({width: 390, height: 800});
  assert.equal(await previousDecision.isDisabled(), true);
  await nextDecision.click();
  assert.equal(await decisionCount(), '4–6 of 8');
  assert.equal(await issueCount(), '1–3 of 10');
  assert.equal(await decisions.getByRole('heading', {name: 'Which export behavior for report 4?'}).count(), 1);
  await nextIssue.click();
  assert.equal(await issueCount(), '4–6 of 10');
  assert.equal(await decisionCount(), '4–6 of 8');
  await nextDecision.click();
  assert.equal(await decisionCount(), '7–8 of 8');
  assert.equal(await nextDecision.isDisabled(), true);
  const secondary = decisions.getByRole('button', {name: /Review decision for Which format for secondary exports/});
  assert.equal(await secondary.getAttribute('data-target-revision'),
    '.overdrive/evidence/roadmap-review/other-reports/R1/index.html');
  await issues.getByRole('button', {name: /^Open task for Blocked report 4/}).click();
  await page.getByRole('navigation', {name: 'Review navigation'}).getByRole('button', {name: 'Overview'}).click();
  assert.equal(await decisionCount(), '7–8 of 8');
  assert.equal(await issueCount(), '4–6 of 10');
  await previousDecision.click();
  assert.equal(await decisionCount(), '4–6 of 8');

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
