import assert from 'node:assert/strict';
import {test} from 'node:test';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {requirementsFixture} from '../skills/overdrive/tests/fixtures/requirements.mjs';
import {updateReviewRecords} from '../skills/overdrive/scripts/review-records.mjs';

test('Review distinguishes a high-priority scoped hold from a deferred medium decision', {
  skip: !process.env.OVERDRIVE_PLAYWRIGHT_PATH && 'set OVERDRIVE_PLAYWRIGHT_PATH for browser validation',
}, async t => {
  const f = await requirementsFixture(t);
  const rule = {title:'Verify',applies:'Local work',pass:'Checks pass',evidence:'Observed results',decider:'Owner',onFail:'Fix'};
  const task = (id,status) => ({id,title:id,summary:'Local work',owner:'Agent',priority:'normal',status,dependencies:[],acceptance:['Verify behavior']});
  const triage = priority => ({priority,rationale:'Assessed current impact, urgency, dependencies and reversibility.',requiredNow:true,authorizedAlternative:false,revisit:'Before the affected action'});
  const model = {title:'Local delivery',summary:'Scoped decision holds',version:'R1',state:'proposed',git:{endpoint:'worktree',state:'agreed'},scope:{in:['Local work'],out:[]},tasks:[task('T1','blocked'),task('T2','ready')],decisions:[{title:'Contract',question:'Choose the contract',owner:'Owner',tasks:['T1'],triage:triage('high')},{title:'Polish',question:'Choose optional label polish',owner:'Owner',tasks:['T2'],triage:triage('medium')}],gates:{approve:[rule],quality:[rule]}};
  writeFileSync(join(f.root,'roadmap.json'),JSON.stringify(model));
  await updateReviewRecords(f.root,['roadmap','local','delivery','roadmap.json']);
  const {chromium} = createRequire(import.meta.url)(process.env.OVERDRIVE_PLAYWRIGHT_PATH);
  const browser = await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage({offline:true});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(pathToFileURL(join(f.root,'.overdrive/review/index.html')).href);
  if(!await page.getByRole('button', {name:'Roadmap',exact:true}).isVisible())await page.getByRole('button',{name:'Delivery',exact:true}).click();
  await page.getByRole('button',{name:'Roadmap',exact:true}).click();
  await page.locator('.ov-inspector button[data-inspector="overview"]').click();
  const pane=page.locator('.ov-inspector');
  assert.match(await pane.innerText(),/high/);assert.match(await pane.innerText(),/medium/);
  assert.equal(await pane.getByRole('heading',{name:'Blocking decision',exact:true}).count(),1);
  assert.equal(await pane.getByRole('heading',{name:'Deferred decision',exact:true}).count(),1);
  assert.deepEqual(errors,[]);
});
