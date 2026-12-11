import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { qualityFixture } from '../skills/overdrive/tests/fixtures/quality-delivery.mjs';
import { loadReviewPage } from '../skills/spin-review/scripts/review-page.mjs';

const playwrightPath = process.env.OVERDRIVE_PLAYWRIGHT_PATH;
const options = {skip: !playwrightPath && 'set OVERDRIVE_PLAYWRIGHT_PATH for browser validation'};
const proof = (path, digit = 'a') => ({path, sha256: digit.repeat(64)});
const revision = proof('requirements/csv/R1/requirements.json');
const acceptance = proof('requirements/csv/R1/acceptance.json', 'b');
const binding = {revision, acceptance};
const road = proof('roadmaps/export/R2/index.html', 'c');
const otherRoad = proof('roadmaps/billing/R3/index.html', 'd');
const task = {id: 'EXPORT', name: 'Filtered export', owner: 'Delivery', state: 'Ready'};
const roadView = (target, version, nodes = [task]) => ({
  id: target.path, group: target.path, version, label: 'Local review', status: 'Draft',
  artifact: target.path + ' · ' + target.sha256, requirements: binding, nodes,
});
const action = (id, target, owner, {kind = 'roadmap.accept', eligible = true, reason} = {}) => ({
  id, kind, title: 'Local review', label: kind === 'roadmap.accept' ? 'Accept roadmap' : 'Request changes',
  eligible, reason, owner, domain: 'overdrive', target, expected: {target}, context: {decisionKind: 'roadmap.accept'},
});
const exchange = (id, question, taskId, requirements = binding) => ({
  id, status: 'waiting', nextOwner: 'Requirements owner', affectedTasks: [taskId],
  request: {question, kind: 'clarification', from: 'overdrive', to: 'hamon', owner: 'Requirements owner',
    requirements, proof: proof('exchanges/' + id + '.json', 'e')},
});
const qualityAction = (title, target, candidate) => ({
  id: title, title, kind: 'quality.approve', label: 'Approve Quality', eligible: true, owner: 'Quality owner',
  domain: 'overdrive', target, expected: {target, candidate},
  context: {decisionKind: 'quality.approve', workflow: target.path, candidate},
});

async function openReview(t, path, section) {
  const {chromium} = createRequire(import.meta.url)(playwrightPath);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({offline: true, viewport: {width:1280, height:720}});
  page.setDefaultTimeout(2200);
  const requests = [];
  page.on('request', request => {if (!request.isNavigationRequest()) requests.push(request.url());});
  const url = pathToFileURL(path).href;
  await page.goto(url + '#' + section);
  return {page, url, requests};
}

async function workspace(t, section, fields = {}) {
  const render = await loadReviewPage();
  const first = exchange('EX-111111111111', 'Which UTC boundary applies?', 'EXPORT');
  const second = exchange('EX-222222222222', 'Can the billing window change?', 'BILL', binding);
  const differentBinding = exchange('EX-333333333333', 'Which historic timezone applies?', 'EXPORT',
    {...binding, acceptance: proof(acceptance.path, 'f')});
  const secondBillingQuestion = exchange('EX-444444444444', 'Who verifies invoice dates?', 'BILL', binding);
  const data = {
    roadmap: [roadView(road, 'R2'), roadView(otherRoad, 'R3', [{...task, id: 'BILL'}])],
    currentTask: {id: 'EXPORT', revision: road.path, owner: 'Delivery', stage: 'review',
      status: 'in-progress', next: 'Verify the CSV contract'},
    changes: {files: [{path: 'src/export.js', staged: 'Modified', unstaged: 'Modified'},
      {path: 'src/nested/sample.js', untracked: true, previous: 'src/old.js'}]},
    central: {actions: [
      action('accept-export', road, 'Reviewer A'),
      action('accept-billing', otherRoad, 'Reviewer B', {eligible: false, reason: 'Resolve the billing hold'}),
      action('accept-legacy', proof(road.path, '7'), 'Reviewer C'),
      action('request-export', road, 'Reviewer A', {kind: 'review.requestChanges'}),
    ]},
    communication: {
      requirements: [
        {id: revision.path, title: 'Filtered CSV export', stream: 'csv', revision: 'R1', owner: 'Requirements owner',
          accepted: true, status: 'Accepted', binding, outcome: 'Export the intended rows',
          requirements: [{id: 'REQ-CSV', behavior: 'Include both UTC dates',
            acceptance: [{id: 'CASE-CSV', text: 'Include the entire selected end day'}]}]},
        {id: 'requirements/csv/R2/requirements.json', title: 'Draft CSV export', stream: 'csv', revision: 'R2',
          status: 'Unverified', issue: 'Acceptance source does not match the reviewed revision.'},
      ],
      exchanges: [first, second, differentBinding, secondBillingQuestion],
    },
    ...fields,
  };
  const folder = mkdtempSync(join(tmpdir(), 'compact-workspace-'));
  t.after(() => rmSync(folder, {recursive:true, force:true}));
  const path = join(folder, 'review.html');
  writeFileSync(path, render(data));
  return openReview(t, path, section);
}

test('Decisions search and filters retain distinct same-title actions and reset without network', options, async t => {
  const {page, requests} = await workspace(t, 'decisions');
  const ready = page.locator('.spin-action-card').filter({hasText: 'Reviewer A'}).first();
  assert.ok((await ready.boundingBox()).height <= 72, 'A basic action fits a compact row');
  await page.getByLabel('Search decisions').fill('accept-legacy');
  await page.getByText('1 of 4 decisions', {exact: true}).waitFor();
  assert.equal(await page.getByText('Reviewer C', {exact: false}).isVisible(), true);
  assert.equal(await page.getByText('Reviewer A', {exact: false}).isVisible(), false);
  await page.getByLabel('Decision state').selectOption({label: 'Blocked'});
  await page.getByText('No decisions match these filters.', {exact: true}).waitFor();
  await page.getByRole('button', {name: 'Reset filters', exact: true}).click();
  await page.getByLabel('Decision type').selectOption({label: 'Feedback'});
  await page.getByText('1 of 4 decisions', {exact: true}).waitFor();
  await page.getByRole('button', {name: 'Request changes', exact: true}).click();
  assert.equal(await page.getByRole('dialog').getByRole('button', {name: 'Request changes', exact: true}).isDisabled(), true);
  assert.deepEqual(requests, []);
});

test('Overview keeps the exact roadmap action, distinct owner and independent hold reachable', options, async t => {
  const {page} = await workspace(t, 'overview');
  const current = page.getByRole('region', {name: 'Current task'});
  await current.getByText('Filtered export', {exact: true}).waitFor();
  assert.match(await current.innerText(), /EXPORT.*Review.*Delivery.*Verify the CSV contract/s);
  const review = page.getByRole('region', {name: 'Needs review', exact: true});
  const exactRow = review.locator('article').filter({hasText: 'Reviewer A'});
  assert.equal(await exactRow.count(), 1);
  assert.equal(await exactRow.getByRole('button', {name: 'Accept roadmap', exact: true}).count(), 1);
  assert.equal(await exactRow.getByRole('button', {name: /Review roadmap/}).getAttribute('data-target-revision'), road.path);
  assert.equal(await review.locator('article').filter({hasText: 'Reviewer C'}).count(), 1);
  assert.equal(await review.locator('article').filter({hasText: 'Resolve the billing hold'}).count(), 1);
});

test('a roadmap action with an outdated digest keeps its evidence and cannot inspect the current revision', options, async t => {
  const {page} = await workspace(t, 'overview');
  const stale = page.getByRole('region', {name: 'Needs review'}).locator('article').filter({hasText: 'Reviewer C'});
  assert.equal(await stale.getByRole('link', {name: 'Inspect revision'}).count(), 0);
  await stale.getByText('Exact revision is unavailable in this review.').waitFor();
  await stale.getByRole('button', {name: 'Accept roadmap', exact: true}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Exact revision is unavailable in this review.').waitFor();
  assert.equal(await dialog.getByRole('link', {name: 'Inspect this revision'}).count(), 0);
  await dialog.getByText('Exact evidence', {exact: true}).click();
  assert.match(await dialog.innerText(), new RegExp('7'.repeat(64)));
  await dialog.getByRole('button', {name: 'Close', exact: true}).click();
  await page.getByRole('region', {name: 'Needs review'})
    .locator('article').filter({hasText: 'Reviewer A'}).getByRole('button', {name: /Review roadmap/}).click();
  const decisions = page.getByRole('region', {name: 'Decisions for this revision'});
  await decisions.getByText(/Reviewer A/).first().waitFor();
  assert.equal(await decisions.getByRole('button', {name: 'Accept roadmap', exact: true}).count(), 1);
  assert.doesNotMatch(await decisions.innerText(), /Reviewer C/);
});

test('Quality inspection requires a unique match for the workflow and candidate', options, async t => {
  const single = proof('workflow/EXPORT-P1.json');
  const multiple = proof('workflow/BILL-P1.json');
  const candidateView = (path, workflow, candidate) => ({
    id: path, label: 'Code evidence', phase: 'implementation', workflow: workflow.path,
    qualityCandidate: candidate, nodes: [],
  });
  const {page} = await workspace(t, 'overview', {
    architecture: [
      candidateView('code/export/C1/index.html', single, '1'.repeat(64)),
      candidateView('code/billing/C1/index.html', multiple, '2'.repeat(64)),
      candidateView('code/billing/C2/index.html', multiple, '2'.repeat(64)),
    ],
    central: {actions: [
      qualityAction('Verify export candidate', single, '1'.repeat(64)),
      qualityAction('Verify billing candidate', multiple, '2'.repeat(64)),
    ]},
  });
  const queue = page.getByRole('region', {name: 'Needs review'});
  const unique = queue.locator('article').filter({hasText: 'Verify export candidate'});
  const link = unique.getByRole('link', {name: 'Inspect revision'});
  const query = new URLSearchParams((await link.getAttribute('href')).split('?')[1]);
  assert.equal(query.get('revision'), 'code/export/C1/index.html');
  assert.equal(query.get('inspector'), 'gates');
  const ambiguous = queue.locator('article').filter({hasText: 'Verify billing candidate'});
  assert.equal(await ambiguous.getByRole('link', {name: 'Inspect revision'}).count(), 0);
  await ambiguous.getByText('Several saved revisions match this decision.').waitFor();
  assert.equal(await ambiguous.getByRole('button', {name: 'Approve Quality'}).isVisible(), true);
});

test('Infrastructure and Architecture retain scoped Quality approval and feedback for the same saved candidate', options, async t => {
  const fixture = await qualityFixture(t);
  const pending = {...fixture.current};
  delete pending.qualityDecision;
  fixture.checkpoint(pending);
  fixture.write('terraform-state.json', {format_version: '1.0', values: {root_module: {resources: []}}});
  const script = fileURLToPath(new URL('../skills/overdrive/scripts/infrastructure-evidence.mjs', import.meta.url));
  fixture.raw(script, '--stack', 'reports', '--revision', 'I1', '--state', 'terraform-state.json', '--workflow', fixture.workflow);
  const infrastructure = '.overdrive/evidence/infrastructure-review/reports/I1.json';
  const architecture = fixture.record.architecture.candidate.path;
  const route = (tab, revision) => tab + '?' + new URLSearchParams({revision});
  const {page, url} = await openReview(t, join(fixture.root, '.overdrive/review/index.html'),
    route('infrastructure', infrastructure));
  const decisions = page.getByRole('region', {name: 'Decisions for this revision'});
  for (const [tab, revision] of [['infrastructure', infrastructure], ['architecture', architecture]]) {
    await page.goto(url + '#' + route(tab, revision));
    await decisions.getByRole('button', {name: 'Approve Quality', exact: true}).waitFor();
    assert.equal(await decisions.getByRole('button', {name: 'Request changes', exact: true}).count(), 1);
  }
  await page.goto(url + '#overview');
  const quality = page.getByRole('region', {name: 'Needs review'}).locator('article')
    .filter({has: page.getByRole('button', {name: 'Approve Quality', exact: true})});
  await quality.getByText('Several saved revisions match this decision.').waitFor();
  assert.equal(await quality.getByRole('link', {name: 'Inspect revision'}).count(), 0);

  fixture.raw(script, '--stack', 'reports-preview', '--revision', 'I1', '--state', 'terraform-state.json', '--workflow', fixture.workflow);
  await page.goto(url + '#' + route('infrastructure', infrastructure));
  await page.reload();
  await page.locator('[data-part="snapshot-heading"]').waitFor();
  assert.equal(await decisions.count(), 0);
  await page.goto(url + '#' + route('architecture', architecture));
  await decisions.getByRole('button', {name: 'Approve Quality', exact: true}).waitFor();
  assert.equal(await decisions.getByRole('button', {name: 'Request changes', exact: true}).count(), 1);
});

test('a unique Infrastructure Quality candidate is an exact global inspection link', options, async t => {
  const target = proof('workflow/INFRA-P1.json');
  const candidate = '1'.repeat(64);
  const revision = '.overdrive/evidence/infrastructure-review/reports/I1.json';
  const {page} = await workspace(t, 'overview', {
    infrastructure: [
      {id: revision, scope: 'reports', label: 'Terraform evidence', version: 'I1',
        workflow: target.path, qualityCandidate: candidate, nodes: []},
      {id: revision.replace('I1.json', 'I0.json'), scope: 'reports', label: 'Earlier Terraform evidence', version: 'I0',
        workflow: target.path, qualityCandidate: '2'.repeat(64), nodes: []},
    ],
    central: {actions: [qualityAction('Verify reports deployment', target, candidate)]},
  });
  const queue = page.getByRole('region', {name: 'Needs review'});
  const link = queue.getByRole('link', {name: 'Inspect revision'});
  const [tab, search] = (await link.getAttribute('href')).split('?');
  assert.equal(tab, '#infrastructure');
  const query = new URLSearchParams(search);
  assert.equal(query.get('revision'), revision);
  assert.equal(query.get('inspector'), 'gates');
});

test('Plan inspection and revision actions require matching terms and source proof', options, async t => {
  const target = proof('workflow/EXPORT-P1.json');
  const source = proof('plans/export.md', 'b');
  const termsSha256 = 'c'.repeat(64);
  const planAction = (owner, expected) => ({
    id: owner, title: 'Review export Plan', kind: 'plan.approve', label: 'Approve plan', eligible: true, owner,
    domain: 'overdrive', target, expected: {target, source, termsSha256, ...expected},
    context: {decisionKind: 'plan.approve', workflow: target.path},
  });
  const {page} = await workspace(t, 'overview', {
    plan: [{
      id: target.path, task: task.id, label: 'Export Plan', version: 'P1', status: 'Draft',
      artifact: target.path, source: source.path + ' · ' + source.sha256, termsSha256, nodes: [],
    }],
    central: {actions: [
      planAction('Exact Plan owner'),
      planAction('Wrong terms owner', {termsSha256: 'd'.repeat(64)}),
      planAction('Wrong source owner', {source: proof(source.path, 'e')}),
    ]},
  });
  const queue = page.getByRole('region', {name: 'Needs review'});
  for (const owner of ['Wrong terms owner', 'Wrong source owner']) {
    const row = queue.locator('article').filter({hasText: owner});
    assert.equal(await row.getByRole('link', {name: 'Inspect revision'}).count(), 0);
    assert.equal(await row.getByRole('button', {name: 'Approve plan'}).isVisible(), true);
  }
  await queue.locator('article').filter({hasText: 'Exact Plan owner'}).getByRole('button', {name: /Review plan/}).click();
  const decisions = page.getByRole('region', {name: 'Decisions for this revision'});
  await decisions.getByText(/Exact Plan owner/).waitFor();
  assert.equal(await decisions.getByRole('button', {name: 'Approve plan'}).count(), 1);
  assert.doesNotMatch(await decisions.innerText(), /Wrong terms owner|Wrong source owner/);
});

test('Requirements keep criteria and validation issues readable while exact proofs are disclosed', options, async t => {
  const {page} = await workspace(t, 'requirements');
  await page.getByText('Acceptance source does not match the reviewed revision.', {exact: true}).waitFor();
  const requirement = page.locator('details[data-requirement-path]').filter({hasText: 'Filtered CSV export'});
  await requirement.locator(':scope > summary').click();
  await requirement.getByText('CASE-CSV · Include the entire selected end day', {exact: true}).waitFor();
  assert.doesNotMatch(await requirement.innerText(), new RegExp(acceptance.sha256));
  await requirement.getByText('Evidence', {exact: true}).click();
  assert.match(await requirement.innerText(), new RegExp(acceptance.sha256));
});

test('Exchanges default to the unique task and binding, preserving explicit expansions and offline filters', options, async t => {
  const {page, url, requests} = await workspace(t, 'exchanges');
  const first = page.locator('[data-exchange-id="EX-111111111111"]');
  const summary = first.locator(':scope > summary');
  assert.equal(await page.locator('[data-exchange-id][open]').count(), 0);
  assert.match(await summary.innerText(), /Which UTC boundary applies\?.*overdrive → hamon.*Requirements owner/s);
  await summary.click();
  await page.getByLabel('Search exchanges').fill('EX-222222222222');
  await page.getByText('1 of 4 exchanges', {exact: true}).waitFor();
  await page.getByLabel('Exchange state').selectOption({label: 'Incorporated'});
  await page.getByText('No exchanges match these filters.', {exact: true}).waitFor();
  await page.getByRole('button', {name: 'Reset filters', exact: true}).click();
  assert.equal(await first.evaluate(node => node.open), true);
  await page.goto(url + '#traceability');
  await page.locator('[data-part="delivery-trace"] [data-exchange-id]').first().waitFor();
  assert.deepEqual(await page.locator('[data-part="delivery-trace"] [data-exchange-id][open]')
    .evaluateAll(rows => rows.map(row => row.dataset.exchangeId)), ['EX-111111111111']);
  await page.getByLabel('Roadmap revision').selectOption(otherRoad.path);
  await page.getByText('Who verifies invoice dates?', {exact: true}).waitFor();
  assert.equal(await page.locator('[data-part="delivery-trace"] [data-exchange-id][open]').count(), 0);
  assert.deepEqual(requests, []);
});

test('Changes keeps folder counts, rename paths and distinct file states usable at narrow widths', options, async t => {
  const {page} = await workspace(t, 'changes');
  await page.setViewportSize({width: 320, height: 650});
  const group = page.locator('[data-change-directory="src"] > summary').first();
  await group.getByText('2 files', {exact: true}).waitFor();
  assert.match(await page.locator('[data-change-path="src/export.js"]').innerText(), /Staged · Modified.*Unstaged · Modified/s);
  const rename = page.locator('[data-change-path="src/nested/sample.js"]');
  assert.match(await rename.innerText(), /From src\/old.js.*Untracked/s);
  await group.click();
  assert.equal(await rename.isVisible(), false);
  await group.click();
  assert.equal(await rename.isVisible(), true);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
