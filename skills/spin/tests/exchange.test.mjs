import {hostname} from 'node:os';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {proof} from '../../overdrive/scripts/repo-evidence.mjs';
import {requirementsFixture} from '../../overdrive/tests/fixtures/requirements.mjs';
import {openExchange,respondExchange,resolveExchange,readExchange,listExchanges} from '../../overdrive/scripts/spin-evidence.mjs';
function request(f,overrides={}){return {schemaVersion:1,id:'EX-111111111111',kind:'clarification',from:'overdrive',to:'hamon',owner:'Owner',question:'Which timezone?',rationale:'Boundary rows differ',expectedResponse:'Governing timezone with evidence',requirements:f.binding??{revision:f.revision},requirementIds:['REQ-111111111111'],criterionIds:['CASE-111111111111'],directionIds:['DIR-111111111111'],origin:{task:'T1',stage:'implementation'},affectedTasks:['T1'],blocking:true,...overrides};}
function answer(f,request,overrides={}){return {schemaVersion:1,id:'ANSWER-111111111111',request,disposition:'existing-intent',answer:'UTC is already accepted',by:'hamon',reference:'Accepted requirement',evidence:[f.revision],...overrides};}
test('both directions preserve request identity and only incorporation closes the loop',async t=>{
 const f=await requirementsFixture(t);const q=request(f);const ref=await openExchange(f.root,q);assert.deepEqual(await openExchange(f.root,q),ref);assert.equal(readExchange(f.root,q.id).status,'open');
 const reply=await respondExchange(f.root,q.id,answer(f,ref));assert.equal(readExchange(f.root,q.id).status,'responded');
 const closure=await resolveExchange(f.root,q.id,{schemaVersion:1,request:ref,response:reply,outcome:'no-change',by:'overdrive',reference:'Requester verified intent',reason:'No approved term changes',evidence:[f.revision]});
 assert.ok(closure.sha256);assert.equal(readExchange(f.root,q.id).status,'incorporated');
 const feedback=request(f,{id:'EX-222222222222',kind:'feedback',from:'hamon',to:'overdrive',affectedTasks:[],origin:{},blocking:false});await openExchange(f.root,feedback);assert.equal(listExchanges(f.root).length,2);
});
test('draft feedback has no accepted handoff authority and proposed changes cannot resolve a hold',async t=>{
 const f=await requirementsFixture(t,{accepted:false});await openExchange(f.root,request(f,{kind:'feedback',from:'hamon',to:'overdrive',origin:{},affectedTasks:[],blocking:false}));
 await assert.rejects(openExchange(f.root,request(f,{id:'EX-222222222222',kind:'handoff',from:'hamon',to:'overdrive'})),/acceptance|accepted/i);
 const view=readExchange(f.root,'EX-111111111111');const response=await respondExchange(f.root,view.id,answer(f,view.request.proof,{disposition:'proposed-change'}));
 await assert.rejects(resolveExchange(f.root,view.id,{schemaVersion:1,request:view.request.proof,response,outcome:'incorporated',by:'hamon',reference:'Not accepted',reason:'Adopt proposal',evidence:[]}),/acceptance|proposal|accepted/i);
});
test('unresolved replies can be followed without overwriting history or accepting forks',async t=>{
 const f=await requirementsFixture(t);const ref=await openExchange(f.root,request(f));
 const first=await respondExchange(f.root,'EX-111111111111',answer(f,ref,{disposition:'unresolved',answer:'Owner decision needed'}));assert.equal(readExchange(f.root,'EX-111111111111').status,'waiting');
 const next=answer(f,ref,{id:'ANSWER-222222222222',previous:first});const final=await respondExchange(f.root,'EX-111111111111',next);assert.deepEqual(await respondExchange(f.root,'EX-111111111111',next),final);
 await assert.rejects(respondExchange(f.root,'EX-111111111111',answer(f,ref,{id:'ANSWER-333333333333',previous:first})),/previous|chain|latest/i);
 assert.equal(readExchange(f.root,'EX-111111111111').responses.length,2);
});
test('conflicting retries preserve the request and status performs no writes',async t=>{
 const f=await requirementsFixture(t);const q=request(f);const ref=await openExchange(f.root,q);const old=readFileSync(join(f.root,ref.path));
 await assert.rejects(openExchange(f.root,{...q,question:'Different question'}),/different|immutable/i);assert.deepEqual(readFileSync(join(f.root,ref.path)),old);
 const snapshot=()=>readdirSync(f.root,{recursive:true,withFileTypes:true}).filter(d=>d.isFile()).map(d=>[join(d.parentPath,d.name),readFileSync(join(d.parentPath,d.name)).toString()]).sort();const before=snapshot();readExchange(f.root,q.id);listExchanges(f.root);assert.deepEqual(snapshot(),before);
 writeFileSync(join(f.root,ref.path),'{}');assert.throws(()=>readExchange(f.root,q.id),/schema|exchange|request/i);
});

test('response proof property order does not break a valid chain',async t=>{
 const f=await requirementsFixture(t);const ref=await openExchange(f.root,request(f));
 const first=await respondExchange(f.root,'EX-111111111111',answer(f,ref,{disposition:'unresolved'}));
 await respondExchange(f.root,'EX-111111111111',answer(f,ref,{id:'ANSWER-222222222222',previous:{sha256:first.sha256,path:first.path}}));
 assert.equal(readExchange(f.root,'EX-111111111111').responses.length,2);
});
test('an interrupted writer with a confirmed dead PID does not permanently block resume',async t=>{
 const f=await requirementsFixture(t);const ref=await openExchange(f.root,request(f));
 const pid=Number(execFileSync(process.execPath,['-e','process.stdout.write(String(process.pid))'],{encoding:'utf8'}));
 const lock=join(f.root,'.overdrive/scratch/.spin-EX-111111111111.lock');mkdirSync(lock);writeFileSync(join(lock,'owner.json'),JSON.stringify({host:hostname(),pid,nonce:'dead-owner'}));
 await respondExchange(f.root,'EX-111111111111',answer(f,ref));assert.equal(readExchange(f.root,'EX-111111111111').status,'responded');
});

test('captured workflow context remains verifiable after its live receipt advances',async t=>{
 const f=await requirementsFixture(t);mkdirSync(join(f.root,'.overdrive/evidence/workflow'),{recursive:true});const path='.overdrive/evidence/workflow/T1.json';writeFileSync(join(f.root,path),JSON.stringify({task:'T1',phase:'before'}));
 const requestBody=request(f,{origin:{task:'T1',stage:'implementation',workflow:proof(f.root,path)}});
 const saved=await openExchange(f.root,requestBody);writeFileSync(join(f.root,path),JSON.stringify({task:'T1',phase:'after'}));
 const view=readExchange(f.root,'EX-111111111111');assert.equal(view.status,'open');assert.notEqual(view.request.origin.workflow.path,path);assert.equal(view.request.origin.workflow.sha256,requestBody.origin.workflow.sha256);
 assert.deepEqual(await openExchange(f.root,requestBody),saved);
});

test('simultaneous dead-owner retries cannot remove a replacement lock or fork responses',async t=>{
 const f=await requirementsFixture(t);const ref=await openExchange(f.root,request(f));
 const {spawn}=await import('node:child_process');const {pathToFileURL}=await import('node:url');
 const pid=Number(execFileSync(process.execPath,['-e','process.stdout.write(String(process.pid))'],{encoding:'utf8'}));
 const lock=join(f.root,'.overdrive/scratch/.spin-EX-111111111111.lock');mkdirSync(lock);writeFileSync(join(lock,'owner.json'),JSON.stringify({host:hostname(),pid,nonce:'dead-owner'}));
 const module=pathToFileURL(join(import.meta.dirname,'../../overdrive/scripts/spin-evidence.mjs')).href;
 const script=`import fs from 'node:fs/promises';import {syncBuiltinESMExports} from 'node:module';
 const [root,lock,index,ref]=process.argv.slice(1);const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const rm=fs.rm;fs.rm=async(path,options)=>{if(path===lock&&!options?.force)await wait(index==='0'?500:700);return rm(path,options);};
 const write=fs.writeFile;fs.writeFile=async(path,...args)=>{const result=await write(path,...args);if(path===lock+'/owner.json')await wait(500);return result;};
 const link=fs.link;fs.link=async(from,to)=>{if(index==='0'&&to.includes('/responses/'))await wait(800);return link(from,to);};syncBuiltinESMExports();
 const {respondExchange}=await import(${JSON.stringify(module)});
 try{await respondExchange(root,'EX-111111111111',{schemaVersion:1,id:'ANSWER-'+index,request:JSON.parse(ref),disposition:'existing-intent',answer:'UTC',by:'hamon',reference:'Accepted intent',evidence:[${JSON.stringify(f.revision)}]});process.stdout.write('saved');}catch(error){process.stdout.write(error.message);process.exitCode=2;}`;
 const results=await Promise.all([0,1].map(index=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,['--input-type=module','-e',script,f.root,lock,String(index),JSON.stringify(ref)],{stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',data=>{output+=data;});child.stderr.on('data',data=>{output+=data;});child.on('error',reject);child.on('close',code=>resolve({code,output}));})));
 const view=readExchange(f.root,'EX-111111111111');assert.equal(view.responses.length,1,JSON.stringify(results));assert.equal(results.filter(x=>x.code===0).length,1,JSON.stringify(results));
 assert.ok(results.some(x=>/in progress|owner|latest/.test(x.output)),JSON.stringify(results));
});
