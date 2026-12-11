import {constants, closeSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {hostname} from 'node:os';
import {join} from 'node:path';
import {directories} from './render-review.mjs';
import {assertStorageWritable,workspaceLockFolder} from './workspace-paths.mjs';

const sameFile=(a,b)=>a.dev===b.dev && a.ino===b.ino;
const sameOwner=(a,b)=>a.host===b.host && a.pid===b.pid && a.nonce===b.nonce;
const localHost=hostname();

// Canonical publication and lifecycle transitions share this ordering boundary.
export const withDelegationControl=(root,operation)=>withWorkspaceLock(root,'delegation-control',operation);

export async function withWorkspaceLock(root,key,operation,options={}) {
  if (!/^[a-zA-Z0-9._-]+$/.test(key) || ['.','..'].includes(key)) throw new Error('Invalid workspace lock key');
  const relative=workspaceLockFolder(root,options);
  const folder=await directories(root,relative,true);
  const lock=join(folder,key);
  const error=options.error ?? (message=>new Error(message));
  const busy=options.busy ?? 'Another workspace update is in progress';
  const inspect=()=>error(busy+'. Inspect '+lock+' and verify ownership before manual recovery.');
  const suffix=options.recoverySuffix??'.recovery';
  if (!['.recovery','.takeover'].includes(suffix)) throw new Error('Invalid lock recovery suffix');
  const guard=lock+suffix;
  const inspectGuard=()=>error(busy+'. Inspect recovery guard '+guard+' and verify no takeover is running before manual recovery.');
  const owner={host:localHost,pid:process.pid,nonce:randomUUID()};
  const parents=relative.split('/').map((_,index,parts)=>join(root,...parts.slice(0,index+1)));
  const identities=parents.map(path=>lstatSync(path));
  function checkParents() {
    if (!parents.every((path,i)=>identities[i].isDirectory() && sameFile(identities[i],lstatSync(path)))) throw inspect();
  }
  function snapshot(path) {
    try {
      checkParents();
      const dir=lstatSync(path);
      if (!dir.isDirectory()) throw inspect();
      const fd=openSync(join(path,'owner.json'),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
      try {
        const file=fstatSync(fd);
        if (!file.isFile() || file.size>4096) throw inspect();
        const record=JSON.parse(readFileSync(fd,'utf8'));
        if (!Number.isSafeInteger(record.pid)||record.pid<1||!record.host||typeof record.nonce!=='string'||!record.nonce) throw inspect();
        return {dir,file,record};
      } finally {closeSync(fd);}
    } catch {throw inspect();}
  }
  function retire(expected) {
    function verify(path) {
      const current=snapshot(path);
      if (!sameFile(current.dir,expected.dir)||!sameFile(current.file,expected.file)||!sameOwner(current.record,expected.record)) throw inspect();
    }
    verify(lock);
    const retired=lock+'.retired-'+randomUUID();
    renameSync(lock,retired);
    verify(retired);
    rmSync(retired,{recursive:true});
  }
  function acquire() {
    checkParents();
    try {mkdirSync(lock,{mode:0o700});}
    catch(e) {if(e.code==='EEXIST') return false; throw e;}
    writeFileSync(join(lock,'owner.json'),JSON.stringify(owner),{flag:'wx',mode:0o600});
    return true;
  }
  checkParents();
  if (lstatSync(guard,{throwIfNoEntry:false})) throw inspectGuard();
  if (!acquire()) {
    const prior=snapshot(lock);
    if (prior.record.host!==localHost) throw inspect();
    let alive=true;
    try {process.kill(prior.record.pid,0);}
    catch(e) {if(e.code!=='ESRCH') throw inspect(); alive=false;}
    if (alive) throw error(busy);
    try {mkdirSync(guard,{mode:0o700});}
    catch(e) {if(e.code==='EEXIST') throw inspectGuard(); throw e;}
    const held=lstatSync(guard);
    try {
      retire(prior);
      if (!acquire()) throw error(busy);
    } finally {
      checkParents();
      if (!sameFile(held,lstatSync(guard))) throw inspect();
      rmdirSync(guard);
    }
  }
  const held=snapshot(lock);
  if (!sameOwner(held.record,owner)) throw inspect();
  try {
    assertStorageWritable(root);
    checkParents();
    if (lstatSync(guard,{throwIfNoEntry:false})) throw inspectGuard();
    return await operation(lock);
  } finally {retire(held);}
}
