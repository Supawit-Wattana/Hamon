import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {createServer} from 'node:http';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {loadReviewPage} from '../skills/spin-review/scripts/review-page.mjs';
const skip=!process.env.OVERDRIVE_PLAYWRIGHT_PATH&&'set OVERDRIVE_PLAYWRIGHT_PATH';
const data={central:{actions:Array.from({length:35},(_,i)=>({id:'action-'+i,kind:'roadmap.accept',title:'Roadmap '+i,label:'Accept roadmap',eligible:true,owner:'Reviewer',domain:'overdrive',target:{path:'roadmaps/report/R'+i+'/index.html',sha256:'a'.repeat(64)}}))},roadmap:[{id:'R1',version:'R1',label:'Report',group:'reports',status:'Draft',nodes:[{id:'T1',name:'Local report',summary:'Inspect the complete report.',checks:[],dependencies:[]}],fields:{},review:{decisions:[]}}]};
test('compact shell keeps navigation reachable and freshness in a disclosure', {skip},async t=>{
 const root=mkdtempSync(join(tmpdir(),'compact-shell-'));t.after(()=>rmSync(root,{recursive:true,force:true}));const path=join(root,'review.html');writeFileSync(path,(await loadReviewPage())(data));const {chromium}=createRequire(import.meta.url)(process.env.OVERDRIVE_PLAYWRIGHT_PATH);const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage({offline:true,viewport:{width:1390,height:834}});await page.goto(pathToFileURL(path).href+'#roadmap');await page.getByRole('heading',{name:'Roadmap review',exact:true}).waitFor();
 assert.ok(await page.locator('.ov-heading h1').evaluate(e=>parseFloat(getComputedStyle(e).fontSize)<=24),'page heading stays compact');
 const status=page.locator('summary[aria-label="Snapshot review status"]');await status.click();await page.getByText('Refresh after CLI updates.',{exact:false}).waitFor();await status.click();
 for(const width of [1024,768,390,320]){await page.setViewportSize({width,height:834});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);const nav=page.getByRole('navigation',{name:'Review navigation'});assert.equal(await nav.getByRole('button').count(),5);const tops=await nav.getByRole('button').evaluateAll(rows=>rows.map(row=>row.getBoundingClientRect().top));assert.ok(Math.max(...tops)-Math.min(...tops)<2,'main navigation stays in one scrollable row');await nav.getByRole('button',{name:'Exchanges',exact:true}).click();assert.equal(await nav.getByRole('button',{name:'Exchanges',exact:true}).getAttribute('aria-pressed'),'true');await nav.getByRole('button',{name:'Delivery',exact:true}).click();}
 await page.setViewportSize({width:390,height:834});const nav=page.getByRole('navigation',{name:'Review navigation'});await nav.getByRole('button',{name:'Decisions',exact:true}).click();const viewport=page.locator('main');await viewport.evaluate(e=>e.scrollTop=350);await page.waitForTimeout(50);const saved=await viewport.evaluate(e=>e.scrollTop);assert.ok(saved>200);await nav.getByRole('button',{name:'Overview',exact:true}).click();await page.goBack();await page.waitForFunction(top=>Math.abs(document.querySelector('main').scrollTop-top)<2,saved);
});

async function shellPage(t, engine, projection, options) {
 const html = (await loadReviewPage())(projection);
 const server = createServer((_req, res) => res.writeHead(200, {'Content-Type': 'text/html'}).end(html));
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 t.after(async () => {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
 });
 const browser = await createRequire(import.meta.url)(process.env.OVERDRIVE_PLAYWRIGHT_PATH)[engine].launch();
 t.after(() => browser.close());
 const page = await browser.newPage(options);
 page.setDefaultTimeout(3500);
 await page.goto('http://127.0.0.1:' + server.address().port + '/#overview');
 return page;
}

test('the compact disclosure fits and main navigation has full touch targets', {skip}, async t => {
 const page = await shellPage(t, 'chromium', data, {hasTouch: true, viewport: {width: 320, height: 834}});
 assert.equal(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), true);
 const status = page.locator('summary[aria-label="Snapshot review status"]');
 await status.click();
 const panel = page.locator('.review-session-popover');
 await panel.getByText('Refresh after CLI updates.', {exact: false}).waitFor();
 const bounds = await panel.boundingBox();
 const controls = page.getByRole('navigation', {name: 'Review navigation'}).getByRole('button');
 const heights = await controls.evaluateAll(rows => rows.map(row => row.getBoundingClientRect().height));
 assert.equal(heights.length, 5);
 assert.deepEqual({withinViewport: bounds.x >= 0 && bounds.x + bounds.width <= 320,
  fullTouchTargets: heights.every(height => height >= 44) && (await status.boundingBox()).height >= 44},
 {withinViewport: true, fullTouchTargets: true},
 JSON.stringify({bounds, heights}));
});

for (const engine of ['chromium', 'webkit']) {
 test(`${engine} restores three distinct scroll positions across Back and Forward`, {skip}, async t => {
  const roadmap = [{...data.roadmap[0], label: 'Export only reports matching the requested date range with stable identifiers'}];
  const page = await shellPage(t, engine, {roadmap}, {viewport: {width: 390, height: 834}});
  const main = page.locator('main');
  await main.evaluate(element => {
   // Keep short sections scrollable while retaining a shared element that can anchor them.
   const trailingContent = document.createElement('div');
   trailingContent.style.cssText = 'flex: none; height: 1500px';
   element.append(trailingContent);
  });
  const navigation = page.getByRole('navigation', {name: 'Review navigation'});
  const scroll = top => main.evaluate((element, value) => {element.scrollTop = value;}, top);
  const readScroll = () => main.evaluate(async element => {
   await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
   return element.scrollTop;
  });
  const active = name => navigation.getByRole('button', {name, exact: true, pressed: true}).waitFor();
  const select = name => navigation.getByRole('button', {name, exact: true}).click();
  await active('Overview');
  await scroll(111);
  assert.equal(await readScroll(), 111);
  await select('Decisions');
  await scroll(222);
  assert.equal(await readScroll(), 222);
  await select('Exchanges');
  await scroll(333);
  assert.equal(await readScroll(), 333);
  const restored = [];
  for (const [direction, name] of [['Back', 'Decisions'], ['Back', 'Overview'],
    ['Forward', 'Decisions'], ['Forward', 'Exchanges']]) {
   await page['go' + direction]();
   await active(name);
   restored.push(await readScroll());
  }
  assert.deepEqual(restored, [222, 111, 222, 333]);
 });
}
