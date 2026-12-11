import assert from 'node:assert/strict';
import {test} from 'node:test';
import {existsSync} from 'node:fs';
import {requirementsFixture} from '../../overdrive/tests/fixtures/requirements.mjs';
import {requirementsCommand} from '../../hamon/scripts/requirements.mjs';
import {qualityFixture} from '../../overdrive/tests/fixtures/quality-delivery.mjs';
import {execFileSync} from 'node:child_process';
const module=new URL('../scripts/review-server.mjs',import.meta.url);
async function fixture(t){const f=await requirementsFixture(t,{accepted:false});assert.ok(existsSync(module),'interactive local server exists');const {serveReviewServer}=await import(module);const {server,url}=await serveReviewServer(f.root);t.after(()=>new Promise(resolve=>server.close(resolve)));const response=await fetch(url);assert.equal(response.status,200);const html=await response.text();const token=/<meta name="spin-review-token" content="([^"]+)"/.exec(html)?.[1];assert.ok(token);const state=await (await fetch(url+'state.json')).json();const action=state.actions.find(a=>a.kind==='requirements.accept');assert.ok(action);return {...f,url,token,action,body:{schemaVersion:1,requestId:'HTTP-111111111111',actionId:action.id,expected:action.expected,by:'Owner',comment:'Owner explicitly accepts fixture'}};}
test('same-origin UI decision writes canonical acceptance and state reports it',async t=>{const f=await fixture(t);const response=await fetch(f.url+'decisions',{method:'POST',headers:{Origin:new URL(f.url).origin,'Content-Type':'application/json','X-Spin-Review-Token':f.token},body:JSON.stringify(f.body)});assert.equal(response.status,200,await response.clone().text());assert.equal((await response.json()).status,'recorded');assert.equal((await requirementsCommand(f.root,['inspect',f.revision.path])).accepted,true);const state=await (await fetch(f.url+'state.json')).json();assert.ok(!state.actions.some(a=>a.kind==='requirements.accept'));});
test('foreign origin missing token wrong method oversized and malformed requests cannot approve',async t=>{const f=await fixture(t);const headers={Origin:new URL(f.url).origin,'Content-Type':'application/json','X-Spin-Review-Token':f.token};for(const [options,status] of [[{method:'POST',headers:{...headers,Origin:'https://foreign.invalid'},body:JSON.stringify(f.body)},403],[{method:'POST',headers:{Origin:headers.Origin,'Content-Type':'application/json'},body:JSON.stringify(f.body)},403],[{method:'DELETE',headers},405],[{method:'POST',headers,body:'x'.repeat(33000)},413],[{method:'POST',headers,body:'{bad'},400],[{method:'POST',headers,body:JSON.stringify({...f.body,command:'write anything'})},400]]){const response=await fetch(f.url+'decisions',options);assert.equal(response.status,status,await response.text());}assert.equal((await requirementsCommand(f.root,['inspect',f.revision.path])).accepted,false);assert.equal((await fetch(f.url+'detail.json?id=../../secret')).status,404);});
test('unchanged state polls have no body and source edits invalidate Quality without focus',async t=>{
 const f=await qualityFixture(t);const current={...f.current};delete current.qualityDecision;f.checkpoint(current);
 const {serveReviewServer}=await import(module);const {server,url}=await serveReviewServer(f.root);t.after(()=>new Promise(resolve=>server.close(resolve)));
 const initial=await (await fetch(url+'state.json')).json();assert.ok(initial.actions.some(a=>a.kind==='quality.approve'));assert.ok(initial.indexed);assert.ok(initial.snapshot.architecture.every(a=>Object.keys(a).sort().join(',')==='digest,id'));
 const poll=await fetch(url+'state.json?version='+initial.version);assert.equal(poll.status,204);assert.equal((await poll.text()).length,0);
 f.write('docs/report.md','# Changed after review\n');let next;
 for(let attempt=0;attempt<30;attempt++){await new Promise(resolve=>setTimeout(resolve,20));const response=await fetch(url+'state.json?version='+initial.version);if(response.status!==204){next=await response.json();break;}}
 assert.ok(next,'source watch invalidated state');assert.ok(!next.actions.some(a=>a.kind==='quality.approve'));
});
test('Git index changes invalidate an open approval without a worktree file edit',async t=>{
 const f=await qualityFixture(t,{endpointKind:'commit',view:'index'});const current={...f.current};delete current.qualityDecision;f.checkpoint(current);
 const {serveReviewServer}=await import(module);const {server,url}=await serveReviewServer(f.root);t.after(()=>new Promise(resolve=>server.close(resolve)));
 const initial=await (await fetch(url+'state.json')).json();assert.ok(initial.actions.some(a=>a.kind==='quality.approve'));execFileSync('git',['restore','--staged','--','docs/report.md'],{cwd:f.root});
 const response=await fetch(url+'state.json?version='+initial.version);assert.equal(response.status,200);assert.ok(!(await response.json()).actions.some(a=>a.kind==='quality.approve'));
});
