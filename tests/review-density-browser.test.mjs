import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {loadReviewPage} from '../skills/spin-review/scripts/review-page.mjs';
import {approvedMilestoneFixture} from '../skills/overdrive/tests/fixtures/milestones.mjs';
import {workspaceData} from '../skills/spin-review/scripts/workspace-review.mjs';
const options={skip:!process.env.OVERDRIVE_PLAYWRIGHT_PATH&&'Playwright unavailable'};
const proof=path=>({path,sha256:'a'.repeat(64)});
function sample(){
 const requirements=Array.from({length:7},(_,i)=>({id:`req/R${i+1}.json`,title:`Requirements revision ${i+1}`,stream:'reports',revision:`R${i+1}`,owner:'Product owner',status:'Draft',revisionProof:proof(`req/R${i+1}.json`)}));
 const exchanges=Array.from({length:12},(_,i)=>({id:`EX-${i+1}`,status:'waiting',nextOwner:'Product owner',blocking:true,request:{schemaVersion:2,question:`Clarify report behavior ${i+1}`,kind:'clarification',from:'overdrive',to:'hamon',owner:'Product owner',affectedWork:[{milestoneId:'M3',taskIds:['T6']}],origin:{milestoneId:'M3',taskId:'T6',stage:'implementation'},triage:{priority:'high',rationale:'Needed for the saved-view behavior.',revisit:'Before the affected task'},rationale:'Preserve bounded local delivery.',expectedResponse:'A specific answer or accepted direction change.',requirementIds:['REQ-04'],directionIds:['DIR-LOCAL'],requirements:{revision:proof(requirements[0].id)},proof:proof(`exchanges/${i+1}.json`)}}));
 return {roadmap:[{id:'road/R1.json',unitKind:'milestone',version:'R1',group:'reports',label:'Reporting',status:'Accepted',nodes:[{id:'M3',name:'Date filters and report preview'}]}],plan:[{id:'plan/P1.json',unitKind:'milestone',milestoneId:'M3',version:'P1',label:'Reporting',status:'Approved'}],currentMilestone:{milestoneId:'M3',roadmap:'road/R1.json',plan:'plan/P1.json',stage:'implementation',status:'in-progress',owner:'Delivery',activeTask:{id:'T6'},progress:{done:6,total:15},next:'Implement T6; independent work may continue.',eligibility:{ready:[{taskId:'T8'},{taskId:'T12'}],blocked:Array.from({length:6},(_,i)=>({task:{taskId:'T'+(i+7)},reason:'Finish prerequisite T6',owner:'Delivery'}))}},central:{actions:Array.from({length:9},(_,i)=>({id:`action-${i}`,kind:'plan.approve',title:`Review candidate ${i}`,label:'Approve plan',owner:'Product owner',domain:'overdrive',eligible:true,target:proof(`plans/${i}.json`),expected:{},context:{decisionKind:'plan.approve'}}))},communication:{requirements,exchanges}};
}
async function open(t,hash,data=sample()){
 const root=mkdtempSync(join(tmpdir(),'review-density-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const file=join(root,'review.html');writeFileSync(file,(await loadReviewPage())(data));
 const {chromium}=createRequire(import.meta.url)(process.env.OVERDRIVE_PLAYWRIGHT_PATH),browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({offline:true,viewport:{width:1390,height:834}});page.setDefaultTimeout(2500);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));t.after(()=>assert.deepEqual(errors,[]));
 const url=pathToFileURL(file).href;await page.goto(url+hash);return {page,url};
}
test('current milestone uses a compact summary and keeps every hold inspectable',options,async t=>{
 const {page}=await open(t,'#overview'),current=page.getByRole('region',{name:'Current milestone'});
 await current.getByText('Date filters and report preview',{exact:true}).waitFor();
 assert.ok((await current.boundingBox()).height<=190);
 const button=await current.getByRole('button',{name:/Open milestone plan/}).boundingBox(),box=await current.boundingBox();assert.ok(button.y<box.y+65);
 assert.match(await current.innerText(),/6\/15 complete/);
 await current.getByText('Required holds · 6',{exact:true}).click();assert.match(await current.innerText(),/T12: Finish prerequisite T6/);
});
test('the review queue scrolls independently and remains keyboard accessible',options,async t=>{
 const {page}=await open(t,'#overview'),queue=page.getByRole('region',{name:'Needs review',exact:true});await queue.locator('article').first().waitFor();
 assert.ok((await queue.boundingBox()).height<=360);assert.ok(await queue.evaluate(el=>el.scrollHeight>el.clientHeight));
 await queue.focus();assert.equal(await queue.evaluate(el=>document.activeElement===el),true);
 await page.keyboard.press('End');await page.waitForFunction(()=>document.querySelector('[aria-labelledby="ov-needs-review"]').scrollTop>0);
 await queue.getByRole('button',{name:'Approve plan',exact:true}).last().focus();assert.equal(await queue.getByRole('button',{name:'Approve plan',exact:true}).last().evaluate(el=>document.activeElement===el),true);
});
test('overview requirement and exchange lists paginate independently without losing disclosures',options,async t=>{
 const {page}=await open(t,'#overview'),requirements=page.getByRole('region',{name:'Requirements and direction'}),exchanges=page.getByRole('region',{name:'Spin exchanges'});
 assert.equal(await requirements.locator('[data-requirement-path]').count(),3);assert.equal(await exchanges.locator('[data-exchange-id]').count(),5);
 await requirements.getByRole('button',{name:'Next requirements page',exact:true}).click();assert.equal(await requirements.locator('[data-requirement-path]').first().getAttribute('data-requirement-path'),'req/R4.json');
 await exchanges.getByRole('button',{name:'Next exchanges page',exact:true}).click();await exchanges.locator('[data-exchange-id="EX-6"] > summary').click();
 await exchanges.getByRole('button',{name:'Next exchanges page',exact:true}).click();assert.equal(await exchanges.locator('[data-exchange-id]').count(),2);assert.equal(await exchanges.getByRole('button',{name:'Next exchanges page',exact:true}).isDisabled(),true);
 await exchanges.getByRole('button',{name:'Previous exchanges page',exact:true}).click();assert.equal(await exchanges.locator('[data-exchange-id="EX-6"]').getAttribute('open'),'');
 assert.equal(await requirements.locator('[data-requirement-path]').first().getAttribute('data-requirement-path'),'req/R4.json');
});
test('an exact off-page requirements link reveals and opens its revision',options,async t=>{
 const {page}=await open(t,'#requirements?requirements=req%2FR7.json&sha256='+'a'.repeat(64));
 const target=page.locator('[data-requirement-path="req/R7.json"]');await target.waitFor();assert.equal(await target.getAttribute('open'),'');assert.equal(await page.locator('[data-requirement-path]').count(),1);
 await page.getByRole('button',{name:'Previous requirements page',exact:true}).click();assert.equal(await page.locator('[data-requirement-path]').first().getAttribute('data-requirement-path'),'req/R4.json');
});
test('exchange details use columns, filters reset pagination, and narrow layouts retain all content',options,async t=>{
 const {page}=await open(t,'#exchanges');await page.locator('[data-exchange-id="EX-1"] > summary').click();
 const detail=page.locator('[data-exchange-id="EX-1"] .spin-communication-detail');assert.ok((await detail.boundingBox()).height<=360);
 for(const text of ['Request and next action','Affected work','REQ-04','DIR-LOCAL','Preserve bounded local delivery.'])assert.match(await detail.innerText(),new RegExp(text));
 await detail.getByText('Evidence',{exact:true}).click();assert.match(await detail.innerText(),/exchanges\/1.json/);
 await page.getByRole('button',{name:'Next exchanges page',exact:true}).click();await page.getByLabel('Search exchanges').fill('EX-12');assert.equal(await page.locator('[data-exchange-id]').count(),1);assert.equal(await page.locator('[data-exchange-id]').getAttribute('data-exchange-id'),'EX-12');
 await page.getByRole('button',{name:'Reset filters',exact:true}).click();assert.equal(await page.locator('[data-exchange-id]').first().getAttribute('data-exchange-id'),'EX-1');
 for(const width of [390,320]){await page.setViewportSize({width,height:834});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
});
test('milestone roadmap inspector calls its details Milestone',options,async t=>{
 const f=await approvedMilestoneFixture(t),data=await workspaceData(f.root),{page}=await open(t,'#roadmap',data);
 await page.getByRole('navigation',{name:'Inspector views'}).getByRole('button',{name:'Milestone',exact:true}).waitFor();
 assert.equal(await page.getByRole('navigation',{name:'Inspector views'}).getByRole('button',{name:'Task',exact:true}).count(),0);
});
test('a uniquely pending bound exchange opens even when it belongs to a later page',options,async t=>{
 const f=await approvedMilestoneFixture(t),data=await workspaceData(f.root);
 data.communication.exchanges=Array.from({length:6},(_,i)=>({id:`SCOPED-${i+1}`,status:i===5?'waiting':'incorporated',request:{schemaVersion:2,kind:'clarification',question:`Scoped question ${i+1}`,requirements:f.binding,affectedWork:[{milestoneId:'M1',taskIds:['T1']}],from:'overdrive',to:'hamon',owner:'Owner'}}));
 const route='#traceability?'+new URLSearchParams({roadmap:f.roadmapSaved.artifact.path,milestone:'M1',plan:f.planSaved.artifact.path,task:'T1'});
 const {page}=await open(t,route,data),pending=page.locator('[data-exchange-id="SCOPED-6"]');await pending.waitFor();assert.equal(await pending.getAttribute('open'),'');
});
