import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {deliveryFixture} from '../skills/spin-review/tests/fixtures/decisions.mjs';
import {serveReviewServer} from '../skills/spin-review/scripts/review-server.mjs';
import {updateReviewRecords} from '../skills/overdrive/scripts/review-records.mjs';
const skip=!process.env.OVERDRIVE_PLAYWRIGHT_PATH&&'set OVERDRIVE_PLAYWRIGHT_PATH';
async function open(t,hash){const f=await deliveryFixture(t);const {server,url}=await serveReviewServer(f.root);const {chromium}=createRequire(import.meta.url)(process.env.OVERDRIVE_PLAYWRIGHT_PATH);const browser=await chromium.launch();t.after(async()=>{await browser.close();await new Promise(resolve=>server.close(resolve));});const page=await browser.newPage();page.setDefaultTimeout(2500);await page.goto(url+hash);return {...f,page,url};}
async function revision(f,decisions=[]){f.write('roadmap-r2.json',{...f.model,version:'R2',title:'Retry proposal',decisions});return updateReviewRecords(f.root,['roadmap','local','draft','roadmap-r2.json']);}
const focus=page=>page.evaluate(()=>window.dispatchEvent(new Event('focus')));
test('an exact detail failure retries on an unchanged live state poll', {skip},async t=>{
 const f=await open(t,'#roadmap');const next=await revision(f);let failed=false;
 await f.page.route('**/detail.json?*',route=>{const q=new URL(route.request().url()).searchParams;if(q.get('id')===next.artifact.path&&!failed){failed=true;return route.abort('failed');}return route.continue();});
 await focus(f.page);await f.page.getByRole('status').filter({hasText:'Evidence refresh unavailable'}).waitFor();assert.equal(failed,true);await focus(f.page);
 await f.page.locator('[data-part="history"]').getByRole('button',{name:/R2/}).waitFor();
});
test('Decisions hydrates a newly recorded deferred roadmap question while it stays open', {skip},async t=>{
 const f=await open(t,'#decisions');await revision(f,[{title:'Polish',question:'Choose optional color label',owner:'Owner',tasks:['T1'],triage:{priority:'medium',rationale:'Reversible display choice',requiredNow:false,authorizedAlternative:false,revisit:'Before visual polish'}}]);
 const deferred=f.page.locator('details').filter({has:f.page.locator('summary').getByText('Deferred decisions · nonblocking',{exact:true})});
 await focus(f.page);await deferred.getByRole('heading',{name:'Choose optional color label',exact:true}).waitFor();assert.match(await deferred.innerText(),/medium/);
});
test('a new live Plan decision can inspect its exact revision from Decisions', {skip}, async t => {
 const f = await open(t, '#decisions');
 const plan = await f.makePlan();
 const artifactReads = [];
 f.page.on('request', request => {
  const url = new URL(request.url());
  if (url.pathname.endsWith('/detail.json') && url.searchParams.has('tab')) {
   artifactReads.push([url.searchParams.get('tab'), url.searchParams.get('id')]);
  }
 });
 await focus(f.page);
 const approve = f.page.getByRole('button', {name: 'Approve plan', exact: true});
 await approve.waitFor();
 assert.equal(artifactReads.some(([tab]) => tab === 'plan'), false);
 await approve.click();
 const inspect = f.page.getByRole('dialog').getByRole('link', {name: 'Inspect this revision'});
 await inspect.waitFor();
 assert.deepEqual(artifactReads.filter(([tab]) => tab === 'plan'), [['plan', plan.path]]);
 assert.equal(await inspect.getAttribute('href'), '#plan?revision=' + encodeURIComponent(plan.path));
 await inspect.click();
 const workspace = f.page.locator('[data-part="snapshot-body"]');
 await workspace.getByText('Document local CSV use; run the declared review.').waitFor();
});
test('overlapping same-digest detail reads keep prepared geometry bound to the displayed artifact', {skip},async t=>{
 const f=await open(t,'#requirements');const next=await revision(f);const updated=f.page.waitForResponse(response=>response.url().includes('state.json')&&response.status()===200);await focus(f.page);await updated;
 let release;const gate=new Promise(resolve=>release=resolve);let entered;const started=new Promise(resolve=>entered=resolve);
 await f.page.route('**/detail.json?*',async route=>{const q=new URL(route.request().url()).searchParams;if(q.get('id')===next.artifact.path){entered();await gate;}await route.continue();});
 await f.page.evaluate(hash=>{location.hash=hash;},'#roadmap?revision='+encodeURIComponent(next.artifact.path));await started;
 f.write('other-observation.md','Unrelated workspace change');const second=f.page.waitForResponse(response=>response.url().includes('state.json')&&response.status()===200);await focus(f.page);await second;release();
 await f.page.locator('[data-part="snapshot-heading"]').filter({hasText:/R2/}).waitFor();await f.page.waitForFunction(()=>document.querySelector('.ov-graph.is-ready')&&!document.querySelector('.ov-layout-notice'));
 assert.equal(await f.page.locator('[data-map-card]').count(),1);
});
