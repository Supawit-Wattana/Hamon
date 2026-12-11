import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {captureCommand} from './evaluation-command.mjs';
test('execution capture retains actual failed command output and identity',async t=>{const root=mkdtempSync(join(tmpdir(),'evaluation-capture-'));t.after(()=>rmSync(root,{recursive:true,force:true}));const out=await captureCommand({cwd:root,output:join(root,'command.json'),runId:'observed-1',command:[process.execPath,'-e','process.stdout.write("actual out");process.stderr.write("actual err");process.exitCode=7;']});assert.equal(out.exitCode,7);const raw=JSON.parse(readFileSync(join(root,'command.json')));assert.equal(raw.stdout,'actual out');assert.equal(raw.stderr,'actual err');assert.equal(raw.runId,'observed-1');assert.equal(raw.kind,'hamon-evaluation-command');});
test('timeout records interruption after process close without claiming a drained native child',async t=>{const root=mkdtempSync(join(tmpdir(),'evaluation-timeout-'));t.after(()=>rmSync(root,{recursive:true,force:true}));const out=await captureCommand({cwd:root,output:join(root,'command.json'),runId:'observed-2',timeoutMs:100,command:[process.execPath,'-e','setInterval(()=>{},1000);']});assert.equal(out.timedOut,true);assert.equal(out.exitCode,null);assert.equal(typeof out.signal,'string');assert.equal(out.nativeDrain,'unverified');});

test('timeout finalizes when an exited child leaves inherited pipes in a descendant',async t=>{
 const root=mkdtempSync(join(tmpdir(),'evaluation-descendant-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const cmd="const {spawn}=require('node:child_process');spawn(process.execPath,['-e','setTimeout(()=>{},3500)'],{stdio:'inherit'}).unref();console.log('started descendant')";
 const start=Date.now(),out=await captureCommand({cwd:root,output:join(root,'command.json'),runId:'descendant',timeoutMs:300,command:[process.execPath,'-e',cmd]});
 assert.ok(Date.now()-start<2500);assert.equal(out.timedOut,true);assert.match(out.stdout,/started descendant/);assert.equal(out.nativeDrain,'unverified');
});

test('capture rejects a blank executable before spawning',async t=>{
 const root=mkdtempSync(join(tmpdir(),'evaluation-command-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 await assert.rejects(captureCommand({cwd:root,output:join(root,'capture.json'),runId:'invalid-executable',command:['  ','']}),/capture needs/i);
});
