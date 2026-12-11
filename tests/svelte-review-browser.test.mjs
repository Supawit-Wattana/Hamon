import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {loadReviewPage} from '../skills/spin-review/scripts/review-page.mjs';
import {prepareReviewLayouts,closeLayoutWorker} from '../skills/spin-review/scripts/review-layout.mjs';
const playwrightPath=process.env.OVERDRIVE_PLAYWRIGHT_PATH;
const skip=!playwrightPath&&'set OVERDRIVE_PLAYWRIGHT_PATH';
after(()=>closeLayoutWorker());
function map(count,shape){
 const nodes=Array.from({length:count},(_,i)=>({id:'CARD-'+(i+1),name:'Review segment '+(i+1),summary:'Inspect complete context safely.',checks:['Check '+(i+1)],state:'Ready',dependencies:[]}));
 const edges=[];if(shape==='layered'){for(let i=10;i<count;i++)for(const offset of [0,-1,1]){const col=i%10;if(col+offset>=0&&col+offset<10)edges.push({from:nodes[i-10+offset].id,to:nodes[i].id,label:'Branch'});}}else for(let i=1;i<count;i++)edges.push({from:nodes[shape==='tree'?Math.floor((i-1)/2):i-1].id,to:nodes[i].id,label:'Connects'});
 return {id:count+'-'+shape,version:'R1',group:count+'-'+shape,label:count+' cards '+shape,title:'Synthetic review',status:'Draft',kind:'neutral',nodes,edges,fields:{},review:{decisions:[]}};
}
test('single HTML renders six complete prepared maps offline with responsive keyboard interaction', {skip},async t=>{
 const root=mkdtempSync(join(tmpdir(),'svelte-offline-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const data={roadmap:[50,100].flatMap(count=>['chain','tree','layered'].map(shape=>map(count,shape))),warnings:['literal </script><b>unsafe</b>']};
 const presentation=await prepareReviewLayouts(root,data);assert.equal(Object.keys(presentation.layouts).length,6);
 const html=(await loadReviewPage())(data,presentation),path=join(root,'review.html');writeFileSync(path,html);
 const {chromium}=createRequire(import.meta.url)(playwrightPath);const browser=await chromium.launch();t.after(()=>browser.close());
 const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});page.setDefaultTimeout(8000);const errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
 for(const artifact of data.roadmap){await page.goto(pathToFileURL(path).href+'#roadmap?revision='+artifact.id);await page.locator('.ov-graph.is-ready').waitFor();assert.equal(await page.locator('[data-map-card]').count(),artifact.nodes.length);assert.equal(await page.locator('.ov-map-edge').count(),artifact.edges.length);assert.equal(await page.locator('.ov-layout-notice').count(),0);}
 const graph=page.locator('.ov-graph'),handle=await graph.elementHandle();const viewport=page.getByRole('application');await viewport.focus();const before=await graph.getAttribute('style');await page.keyboard.press('ArrowRight');assert.notEqual(await graph.getAttribute('style'),before);
 await page.locator('[data-node="CARD-100"]').focus();await page.keyboard.press('Enter');assert.equal(await page.locator('[data-node="CARD-100"]').getAttribute('aria-pressed'),'true');assert.equal(await graph.evaluate((element,original)=>element===original,handle),true);
 await page.getByRole('button',{name:'Fit map',exact:true}).click();await page.getByRole('button',{name:'Zoom in',exact:true}).click();
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);assert.equal(await page.evaluate(()=>typeof window.ELK),'undefined');
 await page.getByRole('button',{name:'Overview',exact:true}).click();await page.waitForTimeout(5200);assert.deepEqual(errors,[]);assert.ok(requests.every(url=>url.startsWith('file:')));assert.equal(await page.locator('b').filter({hasText:'unsafe'}).count(),0);
});
test('snapshot served by a static preview remains offline and cache failure leaves inspectable cards', {skip},async t=>{
 const root=mkdtempSync(join(tmpdir(),'svelte-static-'));t.after(()=>rmSync(root,{recursive:true,force:true}));const artifact=map(2,'chain');artifact.nodes[0].name='Literal <script>content</script> '.repeat(8);
 const html=(await loadReviewPage())({roadmap:[artifact]});const seen=[];const server=createServer((req,res)=>{seen.push(req.url);res.writeHead(200,{'Content-Type':'text/html'});res.end(html);});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const {chromium}=createRequire(import.meta.url)(playwrightPath);const browser=await chromium.launch();t.after(()=>browser.close());const page=await browser.newPage();const requests=[];page.on('request',r=>requests.push(r.url()));await page.goto('http://127.0.0.1:'+server.address().port+'/#roadmap');await page.locator('[data-map-card]').first().waitFor();assert.equal(await page.locator('[data-map-card]').count(),2);await page.locator('[data-node="CARD-1"]').click();assert.ok((await page.locator('[data-part="inspector"]').innerText()).includes(artifact.nodes[0].name.trim()));await page.waitForTimeout(5200);assert.equal(requests.length,1);assert.ok(!seen.some(path=>/state|detail|layout|decisions/.test(path)));
});
