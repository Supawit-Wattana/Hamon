import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { reviewedTermsDigest } from '../skills/overdrive/scripts/evidence.mjs';

const skill = new URL('../skills/overdrive/', import.meta.url);
const playwrightPath = process.env.OVERDRIVE_PLAYWRIGHT_PATH;
const draft = '.hamon/evidence/workflow/REPORT-P2.json';

function workspace(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'overdrive-plan-browser-'));
  t.after(() => rmSync(cwd, {recursive: true, force: true}));
  function write(path, content) {
    const file = join(cwd, path);
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  }
  const run = (script, ...args) => execFileSync(process.execPath, [fileURLToPath(new URL(script, skill)), ...args],
    {cwd, encoding: 'utf8', stdio: 'pipe'});
  const workflow = (...args) => JSON.parse(run('scripts/workflow.mjs', ...args));
  execFileSync('git', ['init', '-q', '--template='], {cwd, stdio: 'pipe'});
  const rule = {title: 'Review delivery', applies: 'Export', pass: 'Pass approved checks',
    evidence: 'Local test run', decider: 'Owner', onFail: 'Revise'};
  const model = {title: 'Reports', version: 'R1', summary: 'Export filtered rows',
    scope: {in: ['Export'], out: []}, state: 'proposed',
    git: {endpoint: 'local commit', state: 'agreed'}, decisions: [],
    gates: {approve: [rule], quality: [rule]},
    tasks: [{id: 'REPORT', title: 'CSV export', summary: 'Filter reports', status: 'ready', owner: 'Owner',
      priority: 'normal', dependencies: [], acceptance: ['Only filtered rows are exported']}]};
  write('roadmap.md', '# Export filtered rows\n\n```overdrive-roadmap\n' + JSON.stringify(model) + '\n```\n');
  const source = workflow('proof', 'roadmap.md');
  write('roadmap.json', {sourceProof: source});
  const roadPath = '.hamon/delivery/roadmaps/reports/R1-draft-1/index.html';
  run('../overdrive-review/scripts/build-roadmap.mjs', 'roadmap.json', roadPath);
  write('roadmap-decision.json', {by: 'Owner', reference: 'roadmap/R1', sha256: source.sha256,
    artifactSha256: workflow('proof', roadPath).sha256});
  const {roadmap} = workflow('roadmap-accept', roadPath, 'roadmap-decision.json');
  const task = '.hamon/delivery/tasks/REPORT.md';
  write(task, '# CSV export\nOutside evidence must stay private\n' +
    '<!-- plan:P1:start -->\n## Behavior\nExport one filtered report.\n<!-- plan:P1:end -->\n' +
    '<!-- plan:P2:start -->\n## Behavior\nExport every filtered report.\n' +
    '<script>window.planCodeRan = true</script>\n<!-- plan:P2:end -->\n');
  write('scope.json', ['docs/report.md']);
  const inventory = workflow('capture', 'scope.json');
  for (const id of ['P1', 'P2']) {
    const path = id === 'P1' ? '.hamon/evidence/workflow/REPORT.json' : draft;
    const planSource = workflow('proof', task, '<!-- plan:' + id + ':start -->', '<!-- plan:' + id + ':end -->');
    const record = {schemaVersion: 3, task: 'REPORT', roadmap, inventory,
      plan: {id, source: planSource, scope: ['docs/report.md'], endpoint: 'local commit', endpointKind: 'commit'},
      quality: {checks: ['report-example'], verifiers: {'report-example': {command: 'npm test'}},
        testPaths: [], productionPaths: [], nonCodePaths: ['docs/report.md']}};
    write(path, record);
    if (id === 'P1') {
      record.plan.approval = {by: 'Owner', reference: 'plan/P1', sha256: planSource.sha256,
        roadmapSha256: roadmap.source.sha256, termsSha256: reviewedTermsDigest(cwd, record)};
      write(path, record);
    }
  }
  run('scripts/workspace-review.mjs');
  return {url: pathToFileURL(join(cwd, '.hamon/review/index.html')).href, pauseApprovedPlan() {
    const checkpoint = {schemaVersion: 2, stage: 'plan', status: 'paused', owner: 'Owner', next: 'Review promotion',
      blocker: 'Owner is reviewing promotion', workflow: '.hamon/evidence/workflow/REPORT.json'};
    appendFileSync(join(cwd, task), '\n```overdrive-checkpoint\n' + JSON.stringify(checkpoint) + '\n```\n');
    run('scripts/workspace-review.mjs');
    return checkpoint.workflow;
  }};
}

test('Plan review exposes the exact draft, planned checks and approval history in the shared viewer', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const {url, pauseApprovedPlan} = workspace(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 1440, height: 850}});
  const part = name => page.locator('[data-part="' + name + '"]');
  const inspector = name => page.locator('.ov-inspector [data-inspector="' + name + '"]');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  assert.equal(await page.getByRole('button', {name: 'Delivery', exact: true}).count(), 1);
  await page.getByRole('button', {name: /Review plan for CSV export/}).click();
  assert.equal(await part('title').innerText(), 'Plan review');
  assert.equal(await part('snapshot-heading').innerText(), 'P2');
  assert.equal(await part('history').getByRole('button', {name: /P2.*Draft.*WIP/}).isVisible(), true);
  assert.equal(await part('map-wip').isVisible(), true);
  assert.match(await part('snapshot-body').innerText(), /Export every filtered report/);
  assert.doesNotMatch(await part('snapshot-body').innerText(), /Outside evidence/);
  assert.equal(await page.evaluate(() => window.planCodeRan), undefined);
  assert.equal(await part('map-tools').isVisible(), false);

  await inspector('details').click();
  assert.match(await part('inspector').innerText(), /Only filtered rows are exported/);
  assert.match(await part('inspector').innerText(), /docs\/report\.md.*local commit/s);
  await inspector('tests').click();
  assert.match(await part('inspector').innerText(), /report-example.*Planned.*npm test/s);
  await inspector('gates').click();
  assert.match(await part('inspector').innerText(), /R1.*Review delivery/s);
  await inspector('evidence').click();
  await part('inspector').getByText('Source and proofs', {exact: true}).click();
  assert.match(await part('inspector').innerText(), /Plan digest.*Terms digest/s);

  await page.getByRole('button', {name: 'Compare', exact: true}).click();
  assert.match(await part('snapshot-body').innerText(), /Export one filtered report.*Export every filtered report/s);
  assert.equal(await part('snapshot-body').locator('article.ov-plan-document').count(), 2);
  assert.match(await page.getByRole('group', {name: 'Compared revisions'}).innerText(), /Baseline.*P1.*Selected.*P2/s);
  assert.equal(await part('inspector-baseline-approval').innerText(), 'Current approval');
  assert.equal(await part('inspector-selected-approval').isVisible(), false);
  await part('inspector').getByRole('button', {name: 'Plan text', exact: true}).click();
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-comparison-field')), 'Plan text');
  await part('history').getByRole('button', {name: /P1.*Current approval/}).click();
  assert.equal(await part('map-approval').innerText(), 'Current approval');
  assert.match(await part('snapshot-body').innerText(), /Export one filtered report/);
  await inspector('gates').click();
  assert.match(await part('inspector').innerText(), /Owner · plan\/P1/);

  await page.setViewportSize({width: 360, height: 740});
  await page.goto(url + '#plan?revision=' + encodeURIComponent(draft));
  assert.equal(await part('snapshot-heading').innerText(), 'P2');
  assert.match(await part('snapshot-body').innerText(), /Export every filtered report/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  const paused = pauseApprovedPlan();
  await page.goto(url);
  await page.goto(url + '#plan?revision=' + encodeURIComponent(paused));
  assert.equal(await part('map-status').innerText(), 'Paused');
  await inspector('gates').click();
  assert.match(await part('inspector').innerText(), /Owner · plan\/P1.*Delivery readiness.*Paused.*Owner is reviewing promotion/s);
  assert.deepEqual(errors, []);
});
