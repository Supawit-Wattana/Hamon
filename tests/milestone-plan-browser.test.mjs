import {test} from 'node:test';import assert from 'node:assert/strict';import {writeFileSync} from 'node:fs';import {join} from 'node:path';import {pathToFileURL} from 'node:url';import {createRequire} from 'node:module';
import {approvedMilestoneFixture} from '../skills/overdrive/tests/fixtures/milestones.mjs';import {workspaceData} from '../skills/spin-review/scripts/workspace-review.mjs';import {loadReviewPage} from '../skills/spin-review/scripts/review-page.mjs';
const skip=!process.env.OVERDRIVE_PLAYWRIGHT_PATH&&'Playwright unavailable';
test('milestone roadmap opens its governing Tasks view with exact child selection and no graph controls', {skip},async t=>{
 const f=await approvedMilestoneFixture(t),data=await workspaceData(f.root),path=join(f.root,'review.html');writeFileSync(path,(await loadReviewPage())(data));
 const {chromium}=createRequire(import.meta.url)(process.env.OVERDRIVE_PLAYWRIGHT_PATH),browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage({offline:true,viewport:{width:1390,height:834}});page.setDefaultTimeout(3000);
 await page.goto(pathToFileURL(path).href+'#roadmap');assert.equal(await page.locator('[data-map-card="M1"]').count(),1);assert.equal(await page.locator('[data-map-card="T1"]').count(),0);
 assert.match(await page.locator('[data-part="history"]').innerText(), /reports/);
 assert.doesNotMatch(await page.locator('[data-part="history"]').innerText(), /milestone-roadmap/);
 await page.getByRole('button',{name:'Milestone',exact:true}).click();await page.getByRole('button',{name:'Open milestone plan',exact:true}).click();
 await page.locator('[data-execution-task="T1"]').waitFor();assert.equal(await page.locator('[data-part="map-tools"]').count(),0);
 assert.match(await page.locator('[data-part="history"] summary strong').innerText(), /^M1$/);
 await page.locator('[data-execution-task="T1"]').click();assert.match(page.url(),/task=T1/);assert.match(await page.locator('[data-part="inspector-panel"]').innerText(),/Filter dates/);
 await page.getByRole('button',{name:'Document',exact:true}).click();assert.equal(await page.locator('[data-execution-task]').count(),0);assert.match(await page.locator('[data-part="snapshot-body"]').innerText(),/Local export/);
 await page.getByRole('button',{name:'Tasks',exact:true}).click();assert.equal(await page.locator('[data-execution-task]').count(),1);
 await page.getByRole('button',{name:'Open delivery trace',exact:true}).click();await page.getByText('Execution tasks → approved obligations',{exact:true}).waitFor();assert.match(await page.locator('[data-part=delivery-trace]').innerText(),/O1/);
 await page.getByRole('button',{name:'Overview',exact:true}).click();assert.match(await page.getByRole('region',{name:'Current milestone'}).innerText(),/M1/);
 for(const width of [320,768,1390]){await page.setViewportSize({width,height:834});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow at '+width);}
});
import {readTaskSet,saveTaskSet} from '../skills/overdrive/scripts/milestone-tasks.mjs';import {governingMilestonePlan} from '../skills/overdrive/scripts/milestone-plan.mjs';import {openExchange} from '../skills/overdrive/scripts/spin-evidence.mjs';
async function openProjection(t,f,hash){const path=join(f.root,'review.html');writeFileSync(path,(await loadReviewPage())(await workspaceData(f.root)));const {chromium}=createRequire(import.meta.url)(process.env.OVERDRIVE_PLAYWRIGHT_PATH),browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage({offline:true,viewport:{width:1390,height:834}});page.setDefaultTimeout(2500);await page.goto(pathToFileURL(path).href+hash);return page;}
test('superseded task links keep their exact identity and milestone Tests shows planned checks',{skip},async t=>{
 const f=await approvedMilestoneFixture(t),set=readTaskSet(f.root,f.state().taskSet,governingMilestonePlan(f.root,f.state()));set.previous=f.state().taskSet;set.reason='Split remaining work';set.tasks.push({...set.tasks[0],id:'T1A'},{...set.tasks[0],id:'T1B'});set.replacements=[{from:'T1',children:['T1A','T1B']}];set.order=['T1A','T1B'];await saveTaskSet(f.root,'M1',{expected:f.stateProof().sha256,requestId:'split',taskSet:set});
 const page=await openProjection(t,f,'#plan?revision='+encodeURIComponent(f.planSaved.artifact.path)+'&task=T1');await page.locator('[data-selected-task-history]').waitFor();assert.match(await page.locator('[data-selected-task-history]').innerText(),/T1 · Replaced task/);assert.equal(await page.locator('[data-execution-task][aria-pressed=true]').count(),0);
 await page.getByRole('button',{name:'Test cases',exact:true}).click();assert.match(await page.locator('[data-part=inspector-panel]').innerText(),/CHECK1/);assert.match(await page.locator('[data-part=inspector-panel]').innerText(),/node --test/);
});
test('implicit requirement-scoped milestone exchanges are visible and uniquely expanded in the task trace',{skip},async t=>{
 const f=await approvedMilestoneFixture(t),s=f.state();await openExchange(f.root,{schemaVersion:2,id:'IMPLICIT',kind:'clarification',from:'overdrive',to:'hamon',owner:'Owner',question:'Confirm this accepted boundary',rationale:'The current task depends on intent',expectedResponse:'Confirm existing intent',blocking:true,triage:{priority:'high',rationale:'Needed now',revisit:'Before editing',requiredNow:true,authorizedAlternative:false},requirements:f.binding,requirementIds:[f.model.requirements[0].id],criterionIds:[],directionIds:[],affectedWork:[],origin:{unitKind:'milestone',milestoneId:'M1',stage:s.stage,checkpoint:f.stateProof(),plan:s.governing.plan,taskSet:s.taskSet}});
 const page=await openProjection(t,f,'#traceability?roadmap='+encodeURIComponent(f.roadmapSaved.artifact.path)+'&milestone=M1&plan='+encodeURIComponent(f.planSaved.artifact.path)+'&task=T1');const request=page.locator('[data-exchange-id=IMPLICIT]');await request.waitFor();assert.equal(await request.getAttribute('open'),'');assert.match(await request.innerText(),/Confirm this accepted boundary/);
});

test('a hundred milestone tasks remain selectable with touch, themes and enlarged text across viewport sizes', {skip}, async t => {
 const f = await approvedMilestoneFixture(t, {prepare(fixture) {
  const first = fixture.planInput.initialTasks[0];
  fixture.planInput.initialTasks = Array.from({length: 100}, (_, index) => ({
   ...first, id: 'T' + (index + 1), outcome: 'Verify local export boundary ' + (index + 1),
   dependencies: index ? ['T' + index] : [],
  }));
 }});
 const path = join(f.root, 'review.html');
 writeFileSync(path, (await loadReviewPage())(await workspaceData(f.root)));
 const {chromium} = createRequire(import.meta.url)(process.env.OVERDRIVE_PLAYWRIGHT_PATH);
 const browser = await chromium.launch();
 t.after(() => browser.close());
 const page = await browser.newPage({offline: true, hasTouch: true, viewport: {width: 1390, height: 834}});
 await page.goto(pathToFileURL(path).href + '#plan?revision=' + encodeURIComponent(f.planSaved.artifact.path));
 const tasks = page.getByRole('region', {name: 'Milestone execution tasks'});
 await tasks.locator('[data-execution-task="T100"]').waitFor();
 assert.equal(await tasks.locator('[data-execution-task]').count(), 100);
 assert.equal(await page.locator('[data-part="map-tools"]').count(), 0);
 assert.equal(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), true);
 for (const theme of ['Light', 'Dark']) {
  await page.getByRole('button', {name: 'Theme', exact: true}).click();
  await page.locator('.ov-theme-menu label').filter({hasText: new RegExp('^' + theme + '$')}).click();
  assert.equal(await page.locator('html').getAttribute('data-theme'), theme.toLowerCase());
  await page.evaluate(() => document.documentElement.style.fontSize = '24px');
  for (const width of [320, 390, 768, 1024, 1280, 1390, 1440]) {
   await page.setViewportSize({width, height: 834});
   const last = tasks.locator('[data-execution-task="T100"]');
   await last.click();
   assert.match(page.url(), /task=T100/);
   assert.match(await page.locator('[data-part="inspector-panel"]').innerText(), /Verify local export boundary 100/);
   assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), theme + ' at ' + width);
  }
 }
});
