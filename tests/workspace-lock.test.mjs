import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {mkdtemp, readFile, rename, mkdir, symlink, writeFile, lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {withWorkspaceLock} from '../skills/overdrive/scripts/workspace-lock.mjs';

const fixture=()=>mkdtemp(join(tmpdir(),'workspace-lock-'));
const lockAt=root=>join(root,'.hamon/runtime/locks/test-lock');
test('a killed writer is recovered and a live writer is protected', async t=>{
  const root=await fixture();
  const url=new URL('../skills/overdrive/scripts/workspace-lock.mjs',import.meta.url);
  const child=spawn(process.execPath,['--input-type=module','-e',
    `import {withWorkspaceLock} from ${JSON.stringify(url.href)}; await withWorkspaceLock(process.argv[1],'test-lock',()=>{process.send('held'); return new Promise(()=>setInterval(()=>{},1000));});`,root],{stdio:['ignore','ignore','inherit','ipc']});
  t.after(()=>child.kill());
  await Promise.race([once(child,'message'),once(child,'exit').then(()=>{throw Error('writer exited early')})]);
  await assert.rejects(withWorkspaceLock(root,'test-lock',()=>assert.fail()),/progress/);
  const exited=once(child,'exit');child.kill('SIGKILL');await exited;
  let release, refused;
  const otherRefused=new Promise(resolve=>{refused=resolve;});
  const held=new Promise(resolve=>{release=resolve;});
  const compete=()=>withWorkspaceLock(root,'test-lock',()=>held).catch(error=>{refused();throw error;});
  const results=Promise.allSettled([compete(),compete()]);
  await otherRefused;release(42);
  const settled=await results;
  assert.deepEqual(settled.filter(item=>item.status==='fulfilled').map(item=>item.value),[42]);
  assert.match(settled.find(item=>item.status==='rejected').reason.message,/progress/);
});
test('replacement lock survives former owner cleanup',async()=>{
  const root=await fixture(),lock=lockAt(root);
  await assert.rejects(withWorkspaceLock(root,'test-lock',async()=>{
    await rename(lock,lock+'.old'); await mkdir(lock); await writeFile(join(lock,'keep'),'replacement');
  }),/inspect/i);
  assert.equal(await readFile(join(lock,'keep'),'utf8'),'replacement');
});
test('dangling owner and lock links require manual inspection',async()=>{
  const root=await fixture(),lock=lockAt(root);
  await mkdir(lock,{recursive:true});await symlink(join(root,'missing'),join(lock,'owner.json'));
  await assert.rejects(withWorkspaceLock(root,'test-lock',()=>assert.fail()),/inspect/i);
  await rename(lock,lock+'.old');await symlink(join(root,'missing'),lock);
  await assert.rejects(withWorkspaceLock(root,'test-lock',()=>assert.fail()),/inspect/i);
  assert.ok((await lstat(lock)).isSymbolicLink());
});

test('legacy owners and owners on other hosts require inspection',async()=>{
  for (const record of [{pid:1,token:'legacy'}, {host:'remote.invalid',pid:1,nonce:'remote'}]) {
    const root=await fixture(), lock=lockAt(root);
    await mkdir(lock,{recursive:true});await writeFile(join(lock,'owner.json'),JSON.stringify(record));
    await assert.rejects(withWorkspaceLock(root,'test-lock',()=>assert.fail()),/inspect/i);
    assert.deepEqual(JSON.parse(await readFile(join(lock,'owner.json'),'utf8')),record);
  }
});

test('an interrupted takeover blocks fresh writers even when the old lock has moved',async()=>{
  const root=await fixture(), guard=lockAt(root)+'.recovery';
  await mkdir(guard,{recursive:true});
  await assert.rejects(withWorkspaceLock(root,'test-lock',()=>42),/inspect recovery guard/i);
  assert.ok((await lstat(guard)).isDirectory());
});

test('cleanup preserves an in-place owner rewrite retaining the nonce',async()=>{
  const root=await fixture(), path=join(lockAt(root),'owner.json');
  await assert.rejects(withWorkspaceLock(root,'test-lock',async()=>{
    const old=JSON.parse(await readFile(path,'utf8'));
    await writeFile(path,JSON.stringify({...old,host:'replacement.invalid'}));
  }),/inspect/i);
  assert.equal(JSON.parse(await readFile(path,'utf8')).host,'replacement.invalid');
});

test('takeover rechecks the PID after probing a dead owner',async t=>{
  const {hostname}=await import('node:os');
  const {writeFileSync}=await import('node:fs');
  const root=await fixture(), lock=lockAt(root), path=join(lock,'owner.json');
  const old={host:hostname(),pid:2147483600,nonce:'same'};
  await mkdir(lock,{recursive:true});await writeFile(path,JSON.stringify(old));
  t.mock.method(process,'kill',(pid,signal)=>{
    assert.equal(pid,old.pid);assert.equal(signal,0);
    writeFileSync(path,JSON.stringify({...old,pid:process.pid}));
    throw Object.assign(new Error('process exited'),{code:'ESRCH'});
  });
  await assert.rejects(withWorkspaceLock(root,'test-lock',()=>42),/inspect/i);
  assert.equal(JSON.parse(await readFile(path,'utf8')).pid,process.pid);
});

test('guard appearing between the first check and mkdir prevents callback entry',async()=>{
  const {execFileSync}=await import('node:child_process');
  const root=await fixture(), lock=lockAt(root);
  const module=new URL('../skills/overdrive/scripts/workspace-lock.mjs',import.meta.url);
  // Interpose precisely at mkdir in an isolated process, after the first guard check.
  const script=`import fs from 'node:fs';import {syncBuiltinESMExports} from 'node:module';
    const [root,lock]=process.argv.slice(1),mkdir=fs.mkdirSync;
    fs.mkdirSync=(path,...args)=>{
      if(path===lock) mkdir(lock+'.recovery');
      return mkdir(path,...args);
    };
    syncBuiltinESMExports();
    const {withWorkspaceLock}=await import(${JSON.stringify(module.href)});
    try {await withWorkspaceLock(root,'test-lock',()=>fs.writeFileSync(root+'/entered','yes'));}
    catch(error) {process.stdout.write(error.message);}`;
  const output=execFileSync(process.execPath,['--input-type=module','-e',script,root,lock],{encoding:'utf8'});
  assert.match(output,/inspect recovery guard/i);
  await assert.rejects(lstat(join(root,'entered')),{code:'ENOENT'});
  assert.ok((await lstat(lock+'.recovery')).isDirectory());
});
