import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requirementsFixture } from '../skills/overdrive/tests/fixtures/requirements.mjs';
import { saveRequirementsRevision } from '../skills/overdrive/scripts/requirements-evidence.mjs';
import { serveReviewServer } from '../skills/spin-review/scripts/review-server.mjs';

const { chromium } = await import(process.env.OVERDRIVE_PLAYWRIGHT_PATH + '/index.mjs');
const revision = 'R2-222222222222';
const title = 'CSV export with additional scope';
const firstScope = 'Keep the inclusive UTC date filter';

test('the decision dialog keeps the exact scope first and its actions visible while long terms scroll', async t => {
  const fixture = await requirementsFixture(t, { accepted: false });
  const scope = [
    firstScope,
    ...Array.from({ length: 20 }, (_, index) =>
      'Report ' + (index + 1) + ' retains the current CSV column order and includes both selected UTC dates'),
  ];
  const target = await saveRequirementsRevision(fixture.root, {
    ...fixture.model,
    revision,
    title,
    scope: { in: scope, out: ['Changes to delivery channels'] },
  });
  const { server, url } = await serveReviewServer(fixture.root);
  const browser = await chromium.launch();
  t.after(async () => {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  });

  for (const [width, height] of [[1280, 720], [390, 844]]) {
    await t.test(width + '×' + height, async t => {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 500 });
      t.after(() => page.close());
      page.setDefaultTimeout(5000);
      const detail = '**/detail.json?id=requirements.accept*';
      let releaseDetail;
      const canLoadDetail = new Promise(resolve => { releaseDetail = resolve; });
      await page.route(detail, async route => {
        await canLoadDetail;
        await route.continue();
      });
      await page.goto(url + '#decisions');
      await page.locator('article').filter({ hasText: title })
        .getByRole('button', { name: 'Accept requirements', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.waitFor();
      const confirmation = dialog.getByLabel('I reviewed this exact revision');
      const disabledBeforeLoading = await confirmation.isDisabled();
      releaseDetail();
      assert.equal(disabledBeforeLoading, true, 'Confirmation requires loaded exact terms');
      const shownScope = dialog.getByText(firstScope, { exact: false }).filter({ visible: true });
      await shownScope.waitFor();
      assert.match(await dialog.innerText(), new RegExp(revision));
      assert.equal(await dialog.getByText(target.sha256, { exact: false }).isVisible(), false);
      const scopeBeforeForm = await shownScope.evaluate(
        scope => Boolean(scope.compareDocumentPosition(scope.closest('form').elements.by) & Node.DOCUMENT_POSITION_FOLLOWING)
      );
      assert.ok(scopeBeforeForm, 'Exact scope precedes the owner and reason fields');

      const evidence = dialog.getByText('Exact evidence', { exact: true });
      const targetHeight = width < 500 ? 44 : 32;
      assert.ok((await evidence.boundingBox()).height >= targetHeight, 'Evidence disclosure keeps the minimum target height');
      const revisionLink = dialog.getByRole('link', { name: 'Inspect this revision' });
      assert.ok((await revisionLink.boundingBox()).height >= targetHeight, 'Revision link keeps the minimum target height');
      await evidence.click();
      assert.ok(await dialog.getByText(target.sha256, { exact: false }).isVisible());
      const close = dialog.getByRole('button', { name: 'Close', exact: true });
      const save = dialog.getByRole('button', { name: 'Accept requirements', exact: true });
      const initialBounds = await Promise.all([close.boundingBox(), save.boundingBox()]);
      for (const field of [dialog.getByLabel('Reason or decision reference'), shownScope]) {
        await field.scrollIntoViewIfNeeded();
        const actionBounds = await Promise.all([close.boundingBox(), save.boundingBox()]);
        assert.deepEqual(actionBounds, initialBounds, 'Scrolling the terms keeps both actions in place');
        for (const bounds of actionBounds) {
          assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= height, 'Header and footer actions remain in the viewport');
          assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width, 'Action fits the viewport width');
          assert.ok(bounds.height >= targetHeight, 'Action keeps the minimum target height');
        }
      }
      assert.equal(await confirmation.isChecked(), false);
      assert.equal(await save.isDisabled(), true);
      await close.click();
      await dialog.waitFor({ state: 'hidden' });
    });
  }
});

test('keyboard focus starts at the dialog heading, returns to its trigger, and survives a recorded action disappearing', async t => {
  const fixture = await requirementsFixture(t, { accepted: false });
  await saveRequirementsRevision(fixture.root, { ...fixture.model, stream: 'report', revision, title });
  const { server, url } = await serveReviewServer(fixture.root);
  const browser = await chromium.launch();
  t.after(async () => {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(5000);
  await page.goto(url + '#decisions');
  const trigger = page.locator('article').filter({ hasText: title })
    .getByRole('button', { name: 'Accept requirements', exact: true });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  const heading = dialog.getByRole('heading', { name: 'Accept requirements', exact: true });
  await heading.waitFor();
  assert.ok(await heading.evaluate(element => document.activeElement === element));
  await page.keyboard.press('Tab');
  assert.ok(await dialog.evaluate(element => element.contains(document.activeElement)));
  await page.keyboard.press('Escape');
  await page.locator('[data-part="decision-dialog"]').waitFor({ state: 'detached' });
  assert.ok(await trigger.evaluate(element => document.activeElement === element));

  await page.keyboard.press('Enter');
  await dialog.getByLabel('Record decision as').fill('Owner');
  await dialog.getByLabel('Reason or decision reference').fill('Accept this fixture revision');
  await dialog.getByLabel('I reviewed this exact revision').check();
  await dialog.getByRole('button', { name: 'Accept requirements', exact: true }).click();
  await dialog.getByRole('status').filter({ hasText: 'Decision recorded' }).waitFor();
  await trigger.waitFor({ state: 'detached' });
  await dialog.getByRole('button', { name: 'Close', exact: true }).and(page.locator('button:enabled')).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('[data-part="decision-dialog"]').waitFor({ state: 'detached' });
  const focused = await page.evaluate(() => document.activeElement.closest('main article')?.querySelector('h3')?.textContent);
  assert.equal(focused, fixture.model.title, 'Focus returns to the surviving review row after the original action disappears');
});
