// Run from an isolated workbench copy. Input files are the six saved prototype graph records.
// OVERDRIVE_PLAYWRIGHT_PATH=/path/to/playwright node tests/review-performance-benchmark.mjs INPUTS CAPTURED_GEOMETRY OUTPUT_DIRECTORY
import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {graphView} from '../skills/spin-review/lib/graph-model.mjs';
import {prepareReviewLayouts, closeLayoutWorker} from '../skills/spin-review/scripts/review-layout.mjs';
import {loadReviewPage} from '../skills/spin-review/scripts/review-page.mjs';

const [inputDirectory, capturedGeometry, outputDirectory] = process.argv.slice(2);
const playwrightPath = process.env.OVERDRIVE_PLAYWRIGHT_PATH;
if (!inputDirectory || !capturedGeometry || !outputDirectory || !playwrightPath) {
  throw new Error('Set OVERDRIVE_PLAYWRIGHT_PATH and supply INPUTS CAPTURED_GEOMETRY OUTPUT_DIRECTORY.');
}
const {chromium} = createRequire(import.meta.url)(playwrightPath);
const viewport = {width:1440,height:900};
const expectedGeometry = JSON.parse(await readFile(capturedGeometry,'utf8'));
const output = resolve(outputDirectory);
const render = await loadReviewPage();
const rows = [];
const nodePreparation = [];
const byteSize = text => Buffer.byteLength(text);
const median = values => values.toSorted((a,b)=>a-b)[Math.floor(values.length/2)];

function snapshotFor(fixture) {
  const dependencies = new Map(fixture.nodes.map(node=>[node.id,[]]));
  for (const {sources, targets} of fixture.graph.edges) dependencies.get(targets[0]).push(sources[0]);
  const nodes = fixture.nodes.map(node=>({...node,dependencies:dependencies.get(node.id)}));
  const roadmap = {id:fixture.id, group:'synthetic', version:'R1', label:fixture.title, status:'Draft',
    note:'Synthetic benchmark fixture', nodes, gates:{approve:[],quality:[]}, fields:{}};
  assert.deepEqual(graphView('roadmap',roadmap).edges.map(({from,to})=>[from,to]),
    fixture.graph.edges.map(({sources,targets})=>[sources[0],targets[0]]));
  return {roadmap:[roadmap],plan:[],design:[],architecture:[],infrastructure:[],warnings:[],checkpointInputs:{}};
}

function payloadSizes(html, presentation) {
  const json = id => html.match(new RegExp(`<script type="application/json" id="${id}">([^]*?)<\\/script>`))[1];
  const initialBytes = byteSize(html);
  const dataBytes = byteSize(json('review-data'));
  const presentationBytes = byteSize(json('review-presentation'));
  const layoutBytes = byteSize(JSON.stringify(presentation.layouts));
  return {initialBytes, dataBytes, layoutBytes, presentationMetadataBytes:presentationBytes-layoutBytes,
    uiAndNoticesBytes:initialBytes-dataBytes-presentationBytes};
}

function assertGeometry(actual, expected, edgeCount) {
  assert.equal(actual.width,expected.width);
  assert.equal(actual.height,expected.height);
  assert.equal(actual.edges,edgeCount);
  const rounded = actual.boxes.map(box=>({...box,x:Math.round(box.x),y:Math.round(box.y)}));
  assert.deepEqual(rounded.toSorted((a,b)=>a.id.localeCompare(b.id)),
    expected.boxes.toSorted((a,b)=>a.id.localeCompare(b.id)));
}

async function instrument(page) {
  await page.addInitScript(()=>{
    const metrics = window.__reviewBenchmark = {overviewPaint:null, maps:[], longTasks:[]};
    let overviewScheduled = false;
    let click;
    const afterPaint = action => requestAnimationFrame(()=>requestAnimationFrame(()=>action(performance.now())));
    new PerformanceObserver(list=>{
      for (const entry of list.getEntries()) metrics.longTasks.push({start:entry.startTime,duration:entry.duration});
    }).observe({type:'longtask',buffered:true});
    document.addEventListener('click',event=>{
      if(event.target.closest('[data-central-delivery]')) click = performance.now();
    },true);
    new MutationObserver(()=>{
      const section = document.getElementById('overdrive-review')?.dataset.section;
      if (!overviewScheduled && section === 'overview' && document.querySelector('[data-part="home"]')) {
        overviewScheduled = true;
        afterPaint(at=>metrics.overviewPaint=at);
      }
      if (click !== undefined && section === 'delivery' && document.querySelector('.ov-graph.is-ready')) {
        const start = click;
        click = undefined;
        afterPaint(at=>metrics.maps.push({start,at}));
      }
    }).observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['data-section','class','hidden']});
  });
}

function phase(start, at, tasks) {
  const overlaps = tasks.filter(task=>task.start<at && task.start+task.duration>start);
  return {ms:at-start, longestTaskMs:Math.max(0,...overlaps.map(task=>task.duration)),
    blockingTimeMs:overlaps.reduce((sum,task)=>sum+Math.max(0,task.duration-50),0)};
}

async function measure(browser, filename, expected, edges) {
  const context = await browser.newContext({viewport,offline:true});
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>requests.push({url:request.url(),type:request.resourceType()}));
  try {
    page.setDefaultTimeout(10000);
    await instrument(page);
    const url = pathToFileURL(filename).href;
    await page.goto(url);
    await page.waitForFunction(()=>window.__reviewBenchmark.overviewPaint !== null);
    const delivery = page.getByRole('button',{name:'Delivery',exact:true});
    const graph = page.locator('.ov-graph.is-ready');
    for (let visit=1;visit<=2;visit++) {
      if (visit===2) await page.getByRole('button',{name:'Overview',exact:true}).click();
      await delivery.click();
      await page.waitForFunction(count=>window.__reviewBenchmark.maps.length===count,visit);
      assert.equal(await page.locator('.ov-layout-notice').count(),0);
      const actual = await graph.evaluate(element=>({
        width:parseFloat(element.style.width),height:parseFloat(element.style.height),
        edges:element.querySelectorAll('.ov-map-edge').length,
        boxes:[...element.querySelectorAll('[data-map-card]')].map(card=>({
          id:card.dataset.mapCard,x:parseFloat(card.style.left),y:parseFloat(card.style.top),
          width:parseFloat(card.style.width),height:parseFloat(card.style.height),
        })),
      }));
      assertGeometry(actual,expected,edges);
    }
    const measured = await page.evaluate(()=>({
      ...window.__reviewBenchmark, browserElk:typeof window.ELK,
      navigationMs:performance.getEntriesByType('navigation')[0].duration,
    }));
    assert.equal(measured.browserElk,'undefined');
    assert.deepEqual(errors,[]);
    assert.deepEqual(requests,[{url,type:'document'}]);
    const [open,reopen] = measured.maps.map(({start,at})=>phase(start,at,measured.longTasks));
    return {navigationMs:measured.navigationMs,overview:phase(0,measured.overviewPaint,measured.longTasks),open,reopen,
      longTasks:measured.longTasks,requests:requests.length};
  } finally {
    await context.close();
  }
}

await mkdir(output,{recursive:true});
const scratch = await mkdtemp(join(output,'.review-benchmark-'));
const browser = await chromium.launch({headless:true});
try {
  for (const expected of expectedGeometry) {
    const fixture = JSON.parse(await readFile(join(inputDirectory,expected.id+'.json'),'utf8'));
    const snapshot = snapshotFor(fixture);
    const start = performance.now();
    const prepared = await prepareReviewLayouts(scratch,snapshot);
    const coldMs = performance.now()-start;
    const cacheStart = performance.now();
    const cached = await prepareReviewLayouts(scratch,snapshot,{cachedOnly:true});
    const cachedMs = performance.now()-cacheStart;
    assert.deepEqual(cached,prepared);
    assert.deepEqual(prepared.warnings,[]);
    const layout = prepared.layouts['roadmap:'+fixture.id];
    assert.ok(layout);
    assertGeometry({...layout,boxes:layout.nodes,edges:layout.edges.length},expected,fixture.graph.edges.length);
    nodePreparation.push({shape:fixture.id,coldMs,cachedMs,firstWorker:nodePreparation.length===0});
    const filename = join(scratch,fixture.id+'.html');
    const html = render(snapshot,prepared);
    const payload = payloadSizes(html,prepared);
    await writeFile(filename,html);
    for (let repeat=1;repeat<=3;repeat++) {
      const metrics = await measure(browser,filename,expected,fixture.graph.edges.length);
      rows.push({shape:fixture.id,cards:fixture.count,edges:fixture.graph.edges.length,repeat,payload,...metrics});
    }
  }
  const summary = nodePreparation.map(({shape})=>{
    const samples = rows.filter(row=>row.shape===shape);
    const phaseMedians = name => ({
      ms:median(samples.map(sample=>sample[name].ms)),
      longestTaskMs:median(samples.map(sample=>sample[name].longestTaskMs)),
      blockingTimeMs:median(samples.map(sample=>sample[name].blockingTimeMs)),
    });
    return {shape,cards:samples[0].cards,edges:samples[0].edges,payload:samples[0].payload,
      navigationMs:median(samples.map(sample=>sample.navigationMs)),overview:phaseMedians('overview'),
      open:phaseMedians('open'),reopen:phaseMedians('reopen')};
  });
  const report = {browser:browser.version(),viewport,mode:'file:// offline; one document request',
    runs:rows.length,method:'Three fresh contexts per shape. Visible Overview and map completion measured at the second animation frame.',
    summary,nodePreparation,measurements:rows};
  await writeFile(join(output,'standalone-performance.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({browser:report.browser,runs:report.runs,summary,nodePreparation},null,2));
} finally {
  await browser.close();
  await closeLayoutWorker();
  await rm(scratch,{recursive:true,force:true});
}
