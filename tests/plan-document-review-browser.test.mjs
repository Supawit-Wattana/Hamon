import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { capture, git, proof } from '../skills/overdrive/scripts/evidence.mjs';
import { refreshWorkspaceReview } from '../skills/overdrive/scripts/workspace-review.mjs';

const playwrightPath = process.env.OVERDRIVE_PLAYWRIGHT_PATH;
const body = [
  '## Outcome',
  '',
  'Keep **filtered reports** and include the `id,total` header.',
  '',
  '## Implementation',
  '',
  '1. Reuse the existing filter.',
  '2. Stream the rows to a CSV writer.',
  '',
  '## Verification',
  '',
  '- [ ] Run the approved local check.',
  '- [x] Reuse the existing fixture.',
  '',
  '| Check | Expected result |',
  '| --- | --- |',
  '| Header | `id,total` |',
  '',
  '```sh',
  'npm test',
  '```',
  '',
  '[Reference](https://example.com/docs) and [unsafe link](javascript:alert%281%29).',
  '<script>window.overdriveMarkupRan = true</script>',
].join('\n');

async function workspace(t) {
  const root = mkdtempSync(join(tmpdir(), 'overdrive-plan-document-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  function write(path, text) {
    const file = join(root, path);
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(file, typeof text === 'string' ? text : JSON.stringify(text));
  }
  git(root, 'init', '-q', '--template=');
  write('roadmap.md', '# Reports\n');
  write('plan.md', body);
  const source = proof(root, 'roadmap.md');
  const artifactPath = '.hamon/delivery/roadmaps/reports/R1/index.html';
  const rule = {title: 'Review this task', applies: 'Delivery', pass: 'Checks pass',
    evidence: 'Local results', decider: 'Owner', onFail: 'Revise'};
  const model = {title: 'Reports', version: 'R1', summary: 'Export CSV', source: source.path, sourceProof: source,
    scope: {in: ['Reports'], out: []}, state: 'proposed', git: {endpoint: 'local commit', state: 'agreed'},
    tasks: [{id: 'REPORT', title: 'Export CSV', summary: 'Export filtered rows', owner: 'Owner', priority: 'normal',
      status: 'ready', dependencies: [], acceptance: ['CSV contains only filtered rows']}],
    decisions: [], gates: {approve: [rule], quality: [rule]}};
  write(artifactPath, '<script type="application/json" id="roadmap-data">' + JSON.stringify(model) + '</script>');
  const artifact = proof(root, artifactPath);
  const scope = ['docs'];
  write('.hamon/evidence/workflow/REPORT.json', {task: 'REPORT', schemaVersion: 3,
    roadmap: {id: 'R1', source, artifact, approval: {by: 'Owner', reference: 'fixture/R1', sha256: source.sha256,
      artifactSha256: artifact.sha256}}, inventory: capture(root, scope, undefined, 'git-blob-v2'),
    plan: {id: 'P1', source: proof(root, 'plan.md'), scope, endpoint: 'local commit', endpointKind: 'commit'},
    quality: {checks: ['export'], verifiers: {export: {command: 'npm test'}}, testPaths: [], productionPaths: [], nonCodePaths: scope}});
  return pathToFileURL(await refreshWorkspaceReview(root)).href + '#plan';
}

test('Plan renders a navigable document and preserves a safe exact source view', {
  skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH to a Playwright install with Chromium',
}, async t => {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width: 1440, height: 850}});
  await page.goto(await workspace(t));
  const panel = page.locator('[data-part="snapshot-body"]');
  assert.equal(await panel.getByRole('heading', {name: 'Outcome', exact: true}).count(), 1);
  assert.equal(await panel.locator('strong').getByText('filtered reports', {exact: true}).count(), 1);
  assert.equal(await panel.locator('ol > li').count(), 2);
  assert.equal(await panel.getByRole('columnheader', {name: 'Check'}).count(), 1);
  assert.equal(await panel.getByRole('checkbox', {checked: true}).count(), 1);
  assert.equal(await panel.getByRole('checkbox', {checked: false}).count(), 1);
  assert.equal(await panel.locator('pre > code').innerText(), 'npm test');
  assert.equal(await panel.getByRole('link', {name: 'Reference'}).getAttribute('href'), 'https://example.com/docs');
  assert.equal(await panel.getByRole('link', {name: 'unsafe link'}).count(), 0);
  assert.equal(await page.evaluate(() => window.overdriveMarkupRan), undefined);

  const contents = panel.getByRole('navigation', {name: 'Plan contents'});
  await page.getByRole('button', {name: 'Contents', exact: true}).click();
  await contents.getByRole('button', {name: 'Verification', exact: true}).click();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Verification');
  assert.equal(await page.evaluate(() => location.hash), '#plan');

  await page.getByRole('button', {name: 'Source', exact: true}).click();
  assert.equal(await panel.locator('pre').textContent(), body);
  await page.getByRole('button', {name: 'Document', exact: true}).click();
  await page.setViewportSize({width: 360, height: 740});
  assert.equal(await panel.getByRole('table').count(), 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
});
