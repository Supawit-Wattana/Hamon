import assert from 'node:assert/strict';
import {test} from 'node:test';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {qualityFixture} from '../skills/overdrive/tests/fixtures/quality-delivery.mjs';
import {proof} from '../skills/overdrive/scripts/evidence.mjs';
import {saveRoadmapAcceptance} from '../skills/overdrive/scripts/roadmap-state.mjs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {requirementsFixture} from '../skills/overdrive/tests/fixtures/requirements.mjs';
import {requirementsCommand} from '../skills/hamon/scripts/requirements.mjs';
import {deliveryFixture} from '../skills/spin-review/tests/fixtures/decisions.mjs';
import {serveReviewServer} from '../skills/spin-review/scripts/review-server.mjs';
import {refreshWorkspaceReview} from '../skills/spin-review/scripts/workspace-review.mjs';
import {saveRequirementsRevision} from '../skills/overdrive/scripts/requirements-evidence.mjs';
import {openExchange} from '../skills/overdrive/scripts/spin-evidence.mjs';
import {canonicalWorkspacePath} from '../skills/overdrive/scripts/workspace-paths.mjs';
const {chromium}=await import(process.env.OVERDRIVE_PLAYWRIGHT_PATH+'/index.mjs');
async function fixture(t,delivery=false){return openFixture(t,delivery?await deliveryFixture(t):await requirementsFixture(t,{accepted:false}));}
async function openFixture(t,f){const {server,url}=await serveReviewServer(f.root);const browser=await chromium.launch({headless:true});t.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve));});const page=await browser.newPage({viewport:{width:1280,height:850}});page.setDefaultTimeout(5000);page.on('pageerror',error=>console.error('BROWSER ERROR:',error.message));await page.goto(url);return {...f,page,url};}
async function decide(page,label){await page.getByRole('navigation',{name:'Review navigation'}).getByRole('button',{name:'Decisions',exact:true}).click();await page.getByRole('button',{name:label,exact:true}).first().click();const dialog=page.getByRole('dialog');await dialog.getByLabel('Record decision as').fill('Owner');await dialog.getByLabel('Reason or decision reference').fill('Synthetic fixture owner explicitly reviews this exact revision');await dialog.getByLabel('I reviewed this exact revision').check();await dialog.getByRole('button',{name:label,exact:true}).click();await dialog.getByRole('status').filter({hasText:'Decision recorded'}).waitFor();return dialog;}
test('central navigation and explicit UI requirement acceptance write the real owner receipt',async t=>{const f=await fixture(t);const {page}=f;for(const label of ['Overview','Decisions','Requirements','Delivery','Exchanges'])assert.equal(await page.getByRole('button',{name:label,exact:true}).count(),1);await page.getByRole('button',{name:'Requirements',exact:true}).click();assert.ok(await page.getByText('Include both UTC dates',{exact:false}).count());assert.equal((await requirementsCommand(f.root,['inspect',f.revision.path])).accepted,false);const dialog=await decide(page,'Accept requirements');assert.equal((await requirementsCommand(f.root,['inspect',f.revision.path])).accepted,true);await dialog.getByRole('button',{name:'Close',exact:true}).click();assert.equal(await page.getByRole('dialog').isVisible(),false);});
test('roadmap and plan can be approved from their exact live UI without entering delivery',async t=>{const f=await fixture(t,true);await decide(f.page,'Accept roadmap');await f.page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();const saved=await f.makePlan();await f.page.reload();await decide(f.page,'Approve plan');const record=JSON.parse(readFileSync(join(f.root,saved.path)));assert.equal(record.plan.approval.by,'Owner');assert.equal(record.plan.approval.reference.includes('review-decisions'),true);});
test('mobile sections fit and canceling an explicit decision saves no acceptance',async t=>{const f=await fixture(t);await f.page.setViewportSize({width:390,height:850});await f.page.getByRole('navigation',{name:'Review navigation'}).getByRole('button',{name:'Decisions',exact:true}).click();await f.page.getByRole('button',{name:'Accept requirements',exact:true}).first().click();const dialog=f.page.getByRole('dialog');await dialog.getByLabel('Record decision as').fill('Owner');await dialog.getByRole('button',{name:'Close',exact:true}).click();assert.equal((await requirementsCommand(f.root,['inspect',f.revision.path])).accepted,false);assert.ok(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));});
test('real Quality UI click records canonical decision and source changes invalidate an open dialog without losing text',async t=>{
 const f=await qualityFixture(t);const current={...f.current};delete current.qualityDecision;rmSync(join(f.root,f.current.qualityDecision.path));f.checkpoint(current);
 const {page}=await openFixture(t,f);const dialog=await decide(page,'Approve Quality');assert.equal(f.run('quality',f.workflow,f.checks).ready,true);await dialog.getByRole('button',{name:'Close',exact:true}).click();
 // Begin another independent fixture to observe an unsaved review during a file change.
 const next=await qualityFixture(t);const unapproved={...next.current};delete unapproved.qualityDecision;next.checkpoint(unapproved);const live=await openFixture(t,next);
 await live.page.getByRole('navigation',{name:'Review navigation'}).getByRole('button',{name:'Decisions',exact:true}).click();await live.page.getByRole('button',{name:'Approve Quality',exact:true}).first().click();const open=live.page.getByRole('dialog');
 await open.getByLabel('Reason or decision reference').fill('Keep this unsent review text');await open.getByLabel('I reviewed this exact revision').check();
 next.write('docs/report.md','# Edited while reviewer is reading\n');await open.getByRole('status').filter({hasText:'This reviewed evidence changed'}).waitFor({timeout:12000});
 assert.equal(await open.getByLabel('Reason or decision reference').inputValue(),'Keep this unsent review text');assert.equal(await open.getByRole('button',{name:'Approve Quality',exact:true}).isDisabled(),true);assert.equal(await open.getByLabel('I reviewed this exact revision').isChecked(),false);
});
test('Design decision and accepted requirement feedback are usable from their exact UI views',async t=>{
 const f=await deliveryFixture(t,{design:true});await saveRoadmapAcceptance(f.root,f.saved.artifact.path,{by:'Owner',reference:'Synthetic Design test acceptance',sha256:f.saved.source.sha256,artifactSha256:f.saved.artifact.sha256});
 f.write('design-source.md','# Local boundary');f.write('design-input.json',{title:'CSV boundary',summary:'Local documentation',sourceProof:proof(f.root,'design-source.md'),roadmapArtifact:f.saved.artifact.path,backend:{nodes:[{id:'docs',name:'Documentation',summary:'Local contract',checks:['Inspect local behavior'],contract:{response:'Local usage'}}]}});
 execFileSync(process.execPath,[fileURLToPath(new URL('../skills/overdrive/scripts/design-evidence.mjs',import.meta.url)),'record','T1','D1','design-input.json'],{cwd:f.root,stdio:'pipe'});
 const {page}=await openFixture(t,f);await decide(page,'Approve design');assert.equal(JSON.parse(readFileSync(join(f.root,'.overdrive/evidence/design-review/T1/decisions/D1.json'))).outcome,'approved');await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
 const before=proof(f.root,f.binding.acceptance.path);await page.getByRole('button',{name:'Requirements',exact:true}).click();await page.locator('[data-requirement-path] > summary').first().click();await page.getByRole('button',{name:'Request changes',exact:true}).first().click();const feedback=page.getByRole('dialog');await feedback.getByLabel('Record decision as').fill('Owner');await feedback.getByLabel('Reason or decision reference').fill('Please propose a follow-up requirement');await feedback.getByLabel('I reviewed this exact revision').check();await feedback.getByRole('button',{name:'Request changes',exact:true}).click();await feedback.getByRole('status').filter({hasText:'Decision recorded'}).waitFor();assert.deepEqual(proof(f.root,before.path),before);
});

test('an indexed later revision opens its exact map after lazy hydration',async t=>{
 const f=await fixture(t,true);const {updateReviewRecords}=await import('../skills/overdrive/scripts/review-records.mjs');
 await f.page.getByRole('navigation',{name:'Review navigation'}).getByRole('button',{name:'Decisions',exact:true}).click();
 f.write('roadmap-r2.json',{...f.model,version:'R2',title:'Later exact proposal',summary:'Only the R2 proposal'});const saved=await updateReviewRecords(f.root,['roadmap','local','draft','roadmap-r2.json']);
 await f.page.evaluate(()=>window.dispatchEvent(new Event('focus')));await f.page.getByRole('heading',{name:'Later exact proposal',exact:true}).waitFor();
 const card=f.page.locator('.spin-action-card').filter({has:f.page.getByRole('heading',{name:'Later exact proposal',exact:true})});await card.getByRole('button',{name:'Accept roadmap',exact:true}).click();await f.page.getByRole('dialog').getByRole('link',{name:'Inspect this revision',exact:true}).click();
 await f.page.locator('[data-part="snapshot-body"] [data-node]').first().waitFor();assert.ok(f.page.url().includes(encodeURIComponent(saved.artifact.path)));
 assert.match(await f.page.locator('[data-part="inspector-revision"]').innerText(),/R2/);
});

test('a lost commit response can recover its original receipt after the action disappears',async t=>{
 const f=await fixture(t);const {page}=f;
 const attempts=[];const results=[];
 await page.route(new URL('decisions',f.url).href,async route=>{
  attempts.push(route.request().postData());
  const response=await route.fetch();
  results.push(await response.json());
  if(attempts.length===1)await route.abort('failed');
  else await route.fulfill({response});
 });
 await page.getByRole('navigation',{name:'Review navigation'}).getByRole('button',{name:'Decisions',exact:true}).click();
 await page.getByRole('button',{name:'Accept requirements',exact:true}).click();
 const dialog=page.getByRole('dialog');
 const reason='Owner approves the exact CSV revision';
 await dialog.getByLabel('Record decision as').fill('Owner');
 await dialog.getByLabel('Reason or decision reference').fill(reason);
 await dialog.getByLabel('I reviewed this exact revision').check();
 const lost=page.waitForEvent('requestfailed',{predicate:request=>request.url()===new URL('decisions',f.url).href});
 await dialog.getByRole('button',{name:'Accept requirements',exact:true}).click();
 await lost;
 assert.equal(results[0].status,'recorded');
 assert.equal((await requirementsCommand(f.root,['inspect',f.revision.path])).accepted,true);
 const before=proof(f.root,f.revision.path.replace('/requirements.json','/acceptance.json'));
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await dialog.getByRole('status').filter({hasText:'This reviewed evidence changed'}).waitFor({timeout:12000});
 assert.equal(await dialog.getByLabel('I reviewed this exact revision').isChecked(),false);
 assert.equal(await dialog.getByLabel('Reason or decision reference').inputValue(),reason);
 assert.equal(await dialog.getByLabel('Reason or decision reference').isDisabled(),true);
 await dialog.getByRole('button',{name:'Recover decision result',exact:true}).click();
 await dialog.getByRole('status').filter({hasText:'Recovered the saved result'}).waitFor();
 assert.deepEqual(attempts,[attempts[0],attempts[0]]);
 assert.equal(results[1].reused,true);
 assert.deepEqual(proof(f.root,before.path),before);
});

test('the task record opens inline in a relocated snapshot and in local interactive review',async t=>{
 const f=await requirementsFixture(t);
 const taskPath='.overdrive/tasks/REPORT.json';
 const checkpoint={schemaVersion:1,stage:'review',status:'in-progress',owner:'Owner',next:'Review the CSV contract'};
 mkdirSync(join(f.root,'.overdrive/tasks'));
 writeFileSync(join(f.root,taskPath),JSON.stringify(checkpoint));
 await refreshWorkspaceReview(f.root);
 const folder=mkdtempSync(join(tmpdir(),'relocated-hamon-review-'));t.after(()=>rmSync(folder,{recursive:true,force:true}));
 const standalone=join(folder,'review.html');
 copyFileSync(join(f.root,'.overdrive/review/index.html'),standalone);
 writeFileSync(join(f.root,taskPath),JSON.stringify({...checkpoint,next:'Review the updated CSV contract'}));

 const browser=await chromium.launch();t.after(()=>browser.close());
 const offline=await browser.newPage({offline:true});offline.setDefaultTimeout(5000);
 const requests=[];offline.on('request',request=>requests.push(request.url()));
 const href=pathToFileURL(standalone).href;
 await offline.goto(href);
 await offline.getByText('Read task record',{exact:true}).click();
 const captured=offline.getByRole('region',{name:'Captured task record'});
 assert.ok((await captured.innerText()).includes(taskPath));
 assert.match(await captured.innerText(),/Review the CSV contract/);
 assert.equal(offline.url(),href);
 assert.deepEqual(requests,[href]);

 const {page,url}=await openFixture(t,f);
 const extra=[];
 page.on('request',request=>{
  if(!['changes.json','state.json'].includes(new URL(request.url()).pathname.split('/').at(-1)))extra.push(request.url());
 });
 await page.getByText('Read task record',{exact:true}).click();
 const current=page.getByRole('region',{name:'Captured task record'});
 assert.ok((await current.innerText()).includes(taskPath));
 assert.match(await current.innerText(),/Review the updated CSV contract/);
 assert.equal(page.url(),url);
 assert.deepEqual(extra,[]);
});

test('offline review keeps exchange bindings and draft decision evidence readable without network requests',async t=>{
 const f=await requirementsFixture(t);
 const literal='Show <script> as literal text';
 const draft=await saveRequirementsRevision(f.root,{...f.model,revision:'R2-222222222222',title:'Later CSV draft',
  features:[{title:'Preserve date filtering',behavior:literal,origin:'Existing export',scope:'Included',
    requirementIds:[f.model.requirements[0].id],criterionIds:[f.model.requirements[0].acceptance[0].id]}]});
 await openExchange(f.root,{schemaVersion:1,id:'EX-111111111111',kind:'clarification',from:'overdrive',to:'hamon',
  owner:'Owner',question:'Which UTC boundary applies?',rationale:'Verify existing behavior',expectedResponse:'Accepted intent',
  requirements:f.binding,requirementIds:[f.model.requirements[0].id],criterionIds:[],directionIds:[],
  origin:{task:'REPORT'},affectedTasks:['REPORT'],blocking:false});
 await refreshWorkspaceReview(f.root);
 const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({offline:true,viewport:{width:390,height:850}});page.setDefaultTimeout(5000);
 const requests=[];page.on('request',request=>{if(!request.isNavigationRequest())requests.push(request.url());});
 await page.goto(pathToFileURL(join(f.root,'.overdrive/review/index.html')).href);
 const navigation=page.getByRole('navigation',{name:'Review navigation'});
 await navigation.getByRole('button',{name:'Exchanges',exact:true}).click();
 const exchange=page.locator('[data-exchange-id="EX-111111111111"]');
 await exchange.getByText('Which UTC boundary applies?',{exact:true}).waitFor();
 assert.match(await exchange.innerText(),/Next owner\s+Owner/);
 await exchange.locator(':scope > summary').click();
 await exchange.getByText('Evidence',{exact:true}).click();
 assert.ok((await exchange.innerText()).includes(f.binding.acceptance.sha256));
 await exchange.getByRole('link',{name:'Inspect these requirements'}).click();
 await page.getByText('Accepted',{exact:true}).first().waitFor();
 assert.equal(await page.locator('details[data-requirement-path][open]').getAttribute('data-requirement-path'),canonicalWorkspacePath(f.revision.path));
 const proposal=page.locator('details[data-requirement-path]').filter({hasText:'Later CSV draft'});
 await proposal.locator(':scope > summary').click();
 await proposal.getByText(literal,{exact:true}).waitFor();
 await proposal.getByRole('button',{name:'Accept requirements',exact:true}).click();
 const dialog=page.getByRole('dialog');
 assert.equal(await dialog.getByRole('button',{name:'Accept requirements',exact:true}).isDisabled(),true);
 assert.match(await dialog.getByRole('status').innerText(),/Snapshot only/);
 assert.equal((await requirementsCommand(f.root,['inspect',draft.path])).accepted,false);
 assert.deepEqual(proof(f.root,f.revision.path),f.revision);
 assert.deepEqual(proof(f.root,f.binding.acceptance.path),f.binding.acceptance);
 assert.deepEqual(requests,[]);
});
