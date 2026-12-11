import assert from 'node:assert/strict';
import {once} from 'node:events';
import {cp, mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {workspaceJoin as join} from '../../overdrive/scripts/workspace-paths.mjs';
import {test} from 'node:test';
import {Worker} from 'node:worker_threads';
import {embeddedSnapshot, reviewJson, sha256} from '../../overdrive/scripts/evidence.mjs';
import {loadReviewPage, workspaceReviewPath} from '../scripts/review-page.mjs';
import {listReviewActions} from '../scripts/review-actions.mjs';
import {submitReviewDecision} from '../scripts/review-decisions.mjs';
import {serveReviewServer} from '../scripts/review-server.mjs';
import {workspaceReviewCommand} from '../scripts/workspace-review.mjs';
import {deliveryFixture} from './fixtures/decisions.mjs';

async function moduleUnderTest(path, entry) {
  const exports = await import(path).catch(error => {
    if (error.code !== 'ERR_MODULE_NOT_FOUND' || error.url !== new URL(path, import.meta.url).href) throw error;
    return {};
  });
  assert.equal(typeof exports[entry], 'function', `${entry} exists`);
  return exports;
}

const roadmap = {id:'road', nodes:[
  {id:'start',name:'Start'},
  {id:'middle',name:'Middle',dependencies:['start']},
  {id:'end',name:'End',dependencies:['middle','absent']},
  {id:'separate',name:'Separate'},
]};

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'spin-review-layout-'));
  t.after(() => rm(root, {recursive:true, force:true}));
  const api = await moduleUnderTest('../scripts/review-layout.mjs', 'prepareReviewLayouts');
  t.after(api.closeLayoutWorker);
  return {...api, root};
}

test('graph projection keeps every visible card and exact supporting design identities', async () => {
  const {graphView, designView, fallbackLayout} = await moduleUnderTest('../lib/graph-model.mjs', 'graphView');
  const design = {id:'d',frontend:{nodes:[{id:'api'},{id:'client'}],edges:[{from:'client',to:'api',label:'Uses'}]},
    backend:{nodes:[{id:'api'}],edges:[]},system:{nodes:[],edges:[]}};
  assert.equal(designView(design).hasSystemMap, false);
  const {nodes, edges} = graphView('design', design);
  assert.deepEqual(nodes.map(node => node.id), ['frontend:api','frontend:client','backend:api']);
  assert.deepEqual(edges.map(({from,to}) => [from,to]), [['frontend:client','frontend:api']]);
  const fallback = fallbackLayout(nodes, edges);
  assert.equal(fallback.nodes.length, 3);
  assert.equal(fallback.nodes[0].width, 208);
  assert.equal(fallback.nodes[0].height, 144);
  assert.equal(fallback.edges[0].id, edges[0].id);
  assert.match(fallback.edges[0].path, /^M/);
});

test('architecture relationships deduplicate repeated records and preserve implicit containment', async () => {
  const {graphView} = await moduleUnderTest('../lib/graph-model.mjs', 'graphView');
  const read = {from:'a',to:'b',label:'Reads',confidence:'observed'};
  const write = {from:'a',to:'b',label:'Writes',confidence:'inferred'};
  const artifact = {nodes:[{id:'a',relationships:[read,write]}, {id:'b',relationships:[read]}, {id:'file',component:'a'}]};
  const {edges} = graphView('architecture', artifact);
  assert.deepEqual(edges.map(({from,to,kind}) => [from,to,kind]), [
    ['a','b','observed'], ['a','b','inferred'], ['a','file','contains'],
  ]);
  assert.equal(new Set(edges.map(edge => edge.id)).size, 3);
  assert.deepEqual(graphView('architecture', artifact).edges, edges);
});

test('cache-only layouts degrade to readable data and reuse a complete prepared layout', async t => {
  const {root,prepareReviewLayouts} = await fixture(t);
  const key = 'roadmap:road';
  const snapshot = {roadmap:[roadmap]};
  const cold = await prepareReviewLayouts(root, snapshot, {cachedOnly:true});
  assert.equal(cold.schemaVersion, 1);
  assert.equal(cold.digests[key], sha256(reviewJson(roadmap)));
  assert.equal(cold.layouts[key], undefined);
  assert.match(cold.warnings.join(' '), /road/i);
  const prepared = await prepareReviewLayouts(root,snapshot);
  const layout = prepared.layouts[key];
  assert.ok(layout, prepared.warnings.join('\n'));
  assert.deepEqual(layout.nodes.map(n => n.id).sort(), ['end','middle','separate','start']);
  assert.deepEqual(layout.edges.map(e => [e.from,e.to]), [['start','middle'],['middle','end']]);
  assert.ok(layout.edges.every(e => Number.isFinite(layout.width) && /^M/.test(e.path)));
  assert.equal(layout.digest, cold.digests[key]);
  assert.deepEqual(await prepareReviewLayouts(root,snapshot,{cachedOnly:true}), prepared);
  const edited = await prepareReviewLayouts(root,{roadmap:[{...roadmap,note:'changed full evidence'}]},{cachedOnly:true});
  assert.notEqual(edited.digests[key], cold.digests[key]);
  assert.equal(edited.layouts[key], undefined);
});

test('an incomplete cache record is recomputed and an unsafe cache path is nonblocking', async t => {
  const {root,prepareReviewLayouts} = await fixture(t);
  const snapshot = {roadmap:[roadmap]};
  const key = 'roadmap:road';
  const {layouts} = await prepareReviewLayouts(root,snapshot);
  assert.ok(layouts[key]);
  const cache = join(root,'.overdrive','review','layouts');
  const [file] = await readdir(cache);
  await writeFile(join(cache,file),JSON.stringify({...layouts[key],nodes:[]}));
  const rebuilt = await prepareReviewLayouts(root,snapshot);
  assert.deepEqual(rebuilt.layouts[key], layouts[key]);
  const target = join(root,'outside-cache');
  await mkdir(target);
  await writeFile(join(target,'sentinel'),'preserve');
  await rm(cache,{recursive:true});
  await symlink(target,cache,'dir');
  const unsafe = await prepareReviewLayouts(root,snapshot);
  assert.ok(unsafe.warnings.length);
  assert.deepEqual(await readdir(target), ['sentinel']);
  assert.equal(await readFile(join(target,'sentinel'),'utf8'), 'preserve');
});

test('a revised projection replaces its derived cache while other revision layouts stay reusable', async t => {
  const {root,prepareReviewLayouts} = await fixture(t);
  const historic = {...roadmap,id:'historic-road'};
  const first = await prepareReviewLayouts(root,{roadmap:[roadmap,historic]});
  const second = await prepareReviewLayouts(root,{roadmap:[{...roadmap,note:'Updated current terms'},historic]});
  assert.notEqual(second.layouts['roadmap:road'].key,first.layouts['roadmap:road'].key);
  assert.deepEqual(second.layouts['roadmap:historic-road'],first.layouts['roadmap:historic-road']);
  assert.equal((await readdir(join(root,'.overdrive','review','layouts'))).length,2);
});

test('cache validation rejects a route detached from its named source and target cards', async t => {
  const {root,prepareReviewLayouts} = await fixture(t);
  const snapshot = {roadmap:[roadmap]};
  const id = 'roadmap:road';
  const {layouts} = await prepareReviewLayouts(root,snapshot);
  const prepared = layouts[id];
  assert.ok(prepared);
  const cache = join(root,'.overdrive','review','layouts');
  const [filename] = await readdir(cache);
  const detached = {...prepared,edges:[{...prepared.edges[0],path:'M0,0L1,1'},...prepared.edges.slice(1)]};
  await writeFile(join(cache,filename),reviewJson(detached));
  const cached = await prepareReviewLayouts(root,snapshot,{cachedOnly:true});
  assert.equal(cached.layouts[id],undefined,'detached route must invalidate the cache');
  const rebuilt = await prepareReviewLayouts(root,snapshot);
  assert.deepEqual(rebuilt.layouts[id],prepared);
});

test('the vendored layout worker loads in an installed bundle under an ESM project', async t => {
  const root = await mkdtemp(join(tmpdir(),'spin-layout-esm-'));
  const installed = join(root,'.agents','skills','spin-review');
  t.after(() => rm(root,{recursive:true,force:true}));
  await writeFile(join(root,'package.json'),JSON.stringify({type:'module'}));
  for (const directory of ['assets','lib','scripts']) await mkdir(join(installed,directory),{recursive:true});
  await cp(new URL('../assets/vendor',import.meta.url),join(installed,'assets','vendor'),{recursive:true});
  await cp(new URL('../lib/graph-model.mjs',import.meta.url),join(installed,'lib','graph-model.mjs'));
  await cp(new URL('../scripts/layout-worker.mjs',import.meta.url),join(installed,'scripts','layout-worker.mjs'));
  const worker = new Worker(join(installed,'scripts','layout-worker.mjs'),{execArgv:[]});
  t.after(() => worker.terminate());
  const settled = once(worker,'message');
  worker.postMessage({key:'test-key',digest:'test-digest',nodes:['alpha'],edges:[]});
  const [answer] = await settled;
  assert.ok(answer.layout,answer.error);
  assert.equal(answer.layout.nodes[0].id,'alpha');
});

test('a cold automatic audit leaves geometry unprepared and a cache conflict cannot prevent acceptance', async t => {
  const {root,saved} = await deliveryFixture(t);
  const page = join(root,workspaceReviewPath);
  const key = 'roadmap:' + saved.artifact.path;
  const cold = embeddedSnapshot(await readFile(page,'utf8'),'review-presentation');
  assert.equal(cold.layouts[key],undefined);
  assert.match(cold.warnings.join(' '),/Prepared geometry is missing/);
  const receipt = JSON.parse(await workspaceReviewCommand(['refresh','--workdir',root,'--json']));
  assert.equal(receipt.path,page);
  const warm = embeddedSnapshot(await readFile(page,'utf8'),'review-presentation');
  assert.ok(warm.layouts[key]);
  const cache = join(root,'.overdrive','review','layouts');
  const target = join(root,'outside-cache');
  await mkdir(target);
  await rm(cache,{recursive:true});
  await symlink(target,cache,'dir');
  const action = (await listReviewActions(root)).find(item => item.kind === 'roadmap.accept' && item.eligible);
  assert.ok(action);
  const result = await submitReviewDecision(root,{
    schemaVersion:1,requestId:'LAYOUT-ACCEPTANCE-1',actionId:action.id,expected:action.expected,
    by:'Owner',comment:'Accept exact fixture evidence.',
  });
  assert.equal(result.status,'recorded');
  assert.ok(result.result.acceptance);
  const acceptedPage = await readFile(page,'utf8');
  assert.equal(embeddedSnapshot(acceptedPage,'review-data').roadmap.find(item=>item.id===saved.artifact.path).status,'Accepted');
  assert.equal(embeddedSnapshot(acceptedPage,'review-presentation').layouts[key],undefined);
  assert.deepEqual(await readdir(target),[]);
});

test('single template renderer stays synchronous and safely binds optional presentation', async () => {
  const render = await loadReviewPage();
  const hostile = '</script><script>changed</script>\u2028\u2029 __SPIN_REVIEW_PRESENTATION__';
  const snapshot = {roadmap:[{...roadmap,note:hostile}],checkpointInputs:{a:'fixture'}};
  const page = render(snapshot,{schemaVersion:1,warnings:[hostile]});
  assert.equal(typeof page,'string');
  assert.ok(render.assets instanceof Map);
  assert.equal(render.assets.size,0);
  assert.deepEqual(embeddedSnapshot(page,'review-data'),snapshot);
  assert.deepEqual(embeddedSnapshot(page,'review-presentation').warnings,[hostile]);
  assert.ok(!page.includes('</script><script>changed'));
  assert.ok(!page.includes('\u2028') && !page.includes('\u2029'));
  assert.equal(embeddedSnapshot(render(snapshot),'review-presentation').schemaVersion,1);
});

test('live layout requires an exact known artifact identity and rejects a stale digest', async t => {
  const {root,saved,makePlan} = await deliveryFixture(t);
  const {server,url} = await serveReviewServer(root);
  t.after(() => new Promise(resolve => server.close(resolve)));
  const state = await (await fetch(url+'state.json')).json();
  const {id,digest} = state.snapshot.roadmap.find(item => item.id === saved.artifact.path);
  const layout = (params, options) => fetch(url+'layout.json?'+new URLSearchParams(params),options);
  const exact = {tab:'roadmap',id,digest};
  const good = await layout(exact);
  assert.equal(good.status,200,await good.clone().text());
  assert.equal((await good.json()).layout.digest,digest);
  assert.equal((await layout({...exact,id:'../../unknown'})).status,404);
  assert.equal((await layout({...exact,tab:'design'})).status,404);
  assert.equal((await layout({...exact,graph:'{}'})).status,404);
  assert.equal((await layout(exact,{headers:{Origin:'https://foreign.invalid'}})).status,403);
  await makePlan();
  const changed = await (await fetch(url+'state.json?fresh=1')).json();
  assert.notEqual(changed.snapshot.roadmap.find(item => item.id === id)?.digest,digest);
  assert.equal((await layout(exact)).status,409);
});

test('live layout discards geometry if its exact artifact changes while the worker is active', async t => {
  const {root,write,saved} = await deliveryFixture(t);
  const {server,url} = await serveReviewServer(root);
  t.after(() => new Promise(resolve => server.close(resolve)));
  const state = await (await fetch(url+'state.json')).json();
  const {id,digest} = state.snapshot.roadmap.find(item => item.id === saved.artifact.path);
  const source = await readFile(join(root,id),'utf8');
  const edited = source.replace('Document CSV','Update the CSV guide');
  assert.notEqual(edited,source);
  const send = Worker.prototype.postMessage;
  t.mock.method(Worker.prototype,'postMessage',function (message) {
    // Put the fixture edit after the initial server read, then let ELK run normally.
    write(id,edited);
    return send.call(this,message);
  });
  const result = await fetch(url+'layout.json?'+new URLSearchParams({tab:'roadmap',id,digest}));
  assert.equal(result.status,409,await result.clone().text());
  assert.match((await result.json()).error,/while preparing/);
});

test('versioned lazy detail cannot assign new contents to an old index digest', async t => {
  const {root,saved,makePlan} = await deliveryFixture(t);
  const {server,url} = await serveReviewServer(root);
  t.after(() => new Promise(resolve => server.close(resolve)));
  const state = await (await fetch(url+'state.json')).json();
  const {id,digest} = state.snapshot.roadmap.find(item => item.id === saved.artifact.path);
  const detail = url+'detail.json?'+new URLSearchParams({tab:'roadmap',id,digest});
  const found = await (await fetch(detail)).json();
  assert.equal(found.digest,digest);
  assert.equal(sha256(reviewJson(found.artifact)),digest);
  await makePlan();
  await fetch(url+'state.json?fresh=1');
  assert.equal((await fetch(detail)).status,409);
  assert.equal((await fetch(url+'detail.json?'+new URLSearchParams({id}))).status,200);
});
