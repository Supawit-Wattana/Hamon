import {lstatSync,existsSync,readFileSync,readdirSync} from 'node:fs';
import {mkdir,writeFile,rename,rm,copyFile,chmod} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {join,dirname} from 'node:path';
import {canonicalWorkspacePath,selectedStorage} from './workspace-paths.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const gate='.hamon-migration.json', runner='.hamon-migration.lock';
const legacyKnown=new Set(['evidence','tasks','milestones','multi-agent','scratch','review','runtime','workspace.json','roadmap.md','learnings.md','.gitignore','guardrail-policy.json','context-policy.json','guardrail.json']);
const unknownFiles=files=>files.filter(row=>!legacyKnown.has(row.path.split('/')[1])).map(row=>canonicalWorkspacePath(row.path));
export const domainDirectories=['requirements','delivery/tasks','delivery/milestones','delivery/roadmaps','delivery/plans','delivery/milestone-plans','coordination/exchanges','coordination/assignments','coordination/workers','evidence','config','runtime/locks','review','scratch','migrations'];
function direct(root,path,kind){const stat=lstatSync(join(root,path));if(stat.isSymbolicLink()||!stat[kind]())throw new Error('Migration requires direct workspace paths: '+path);return stat;}
function inventory(root,base='.overdrive'){
 const result=[];function walk(path){const absolute=join(root,path),stat=lstatSync(absolute);if(stat.isSymbolicLink())throw new Error('Migration requires direct files/directories, not symlinks: '+path);if(stat.isDirectory()){for(const name of readdirSync(absolute).sort())walk(path+'/'+name);}else if(stat.isFile())result.push({path:'.overdrive'+path.slice(base.length),sha256:hash(readFileSync(absolute)),mode:stat.mode&0o777});else throw new Error('Unsupported workspace file: '+path);}
 walk(base);return result;
}
// Migration rechecks idleness after publishing its gate. Read the legacy tree
// directly here because ordinary workspace path resolution rejects that gate.
function assertDelegatedWritersIdle(root){
 if(present(root,'.overdrive/runtime/delegated-writer.json'))throw new Error('Release the delegated writer before migrating storage');
 const base='.overdrive/evidence/delegation';
 for(const path of ['.overdrive/evidence',base]){
  if(!present(root,path))return;
  direct(root,path,'isDirectory');
 }
 for(const id of readdirSync(join(root,base))){
  if(!/^[a-f0-9]{64}$/.test(id))continue;
  const folder=base+'/'+id,events=folder+'/events';
  direct(root,folder,'isDirectory');
  if(!present(root,events))continue;
  direct(root,events,'isDirectory');
  const names=readdirSync(join(root,events)).filter(name=>!name.startsWith('.pending-')).sort();
  let previous=null,writer=false,drained=false;
  for(const [index,name] of names.entries()){
   const path=events+'/'+name;
   direct(root,path,'isFile');
   const {sha256,...event}=JSON.parse(readFileSync(join(root,path),'utf8'));
   if(name!==String(index).padStart(12,'0')+'.json'||event.assignmentSha256!==id||event.previous!==previous||hash(JSON.stringify(event))!==sha256)throw new Error('Invalid delegated writer history; inspect before migrating storage');
   if(index===0)writer=event.state==='prepared'&&Boolean(event.writerToken);
   if(['returned','stopped-cancelled'].includes(event.state)&&event.drained===true)drained=true;
   previous=sha256;
  }
  if(writer&&!drained)throw new Error('Drain the pending delegated writer before migrating storage');
 }
}
function assertIdle(root){
 function walk(path){if(!existsSync(join(root,path)))return;const stat=lstatSync(join(root,path));if(stat.isSymbolicLink())throw new Error('Expected direct workspace paths');
  if(path==='.overdrive/scratch/delegation-control'||path.startsWith('.overdrive/scratch/delegation-control.')||/(?:guardrail-lock|checkpoint-lock|\.workspace-setup-lock|\.review-lock-|\.spin-.*\.lock|\.central-review-lock-|\.learnings-lock)/.test(path))throw new Error('A workspace writer lock is active: '+path);
  if(stat.isDirectory())for(const name of readdirSync(join(root,path)))walk(path+'/'+name);
 }
 assertDelegatedWritersIdle(root);
 walk('.overdrive/scratch');walk('.overdrive/runtime');walk('.overdrive/.learnings-lock');
 if(existsSync(join(root,'.overdrive/guardrail.json')))throw new Error('Release the active guardrail before migrating storage');
}
function validateVersion(root){
 const path='.overdrive/workspace.json';if(!existsSync(join(root,path)))return;
 direct(root,path,'isFile');let version;try{version=JSON.parse(readFileSync(join(root,path),'utf8')).schemaVersion;}catch{throw new Error('Invalid workspace version; restore it before migration');}
 if(!Number.isSafeInteger(version)||version<1)throw new Error('Invalid workspace version; restore it before migration');
 if(version>4)throw new Error('Workspace version '+version+' is newer than supported version 4');
}
async function safeMkdir(root,path){let current='';for(const part of path.split('/')){current=current?current+'/'+part:part;await mkdir(join(root,current)).catch(e=>{if(e.code!=='EEXIST')throw e;});direct(root,current,'isDirectory');}}
function present(root,path){try{lstatSync(join(root,path));return true;}catch(error){if(error.code==='ENOENT')return false;throw error;}}
async function journal(root,data){direct(root,gate,'isFile');const tmp=join(root,runner,'journal-'+randomUUID());await writeFile(tmp,JSON.stringify(data,null,2)+'\n',{flag:'wx'});await rename(tmp,join(root,gate));}
function readJournal(root){direct(root,gate,'isFile');const value=JSON.parse(readFileSync(join(root,gate),'utf8'));if(value.schemaVersion!==1||!/^[a-f0-9-]{36}$/.test(value.id)||!['copying','staged','source-moved','published','finalizing'].includes(value.phase)||!Array.isArray(value.files))throw new Error('Invalid migration journal; preserve it for recovery');for(const row of value.files)if(typeof row.path!=='string'||!row.path.startsWith('.overdrive/')||row.path.split('/').some(p=>!p||p==='.'||p==='..')||/[\\\0\r\n]/.test(row.path)||!/^([a-f0-9]{64})$/.test(row.sha256)||!Number.isInteger(row.mode)||row.mode<0||row.mode>0o777)throw new Error('Invalid migration inventory');assertUnique(value.files);return value;}
function assertUnique(files){const paths=new Set();for(const row of files){const target=canonicalWorkspacePath(row.path);if(paths.has(target))throw new Error('Migration path collision: '+target);paths.add(target);}}
function verifyFiles(root,files,location){for(const row of files){const path=location(row.path);let parent=dirname(path);while(parent!=='.'){direct(root,parent,'isDirectory');parent=dirname(parent);}const stat=direct(root,path,'isFile');if(hash(readFileSync(join(root,path)))!==row.sha256||(stat.mode&0o777)!==row.mode)throw new Error('Workspace changed during migration: '+row.path);}}
function verifyMapped(root,files,base){
 verifyFiles(root,files,p=>canonicalWorkspacePath(p).replace(/^\.hamon/,base));
 const sort=rows=>rows.sort((a,b)=>a.path.localeCompare(b.path));
 const expected=sort(files.map(row=>({...row,path:canonicalWorkspacePath(row.path)})));
 const actual=sort(inventory(root,base).map(row=>({...row,path:'.hamon'+row.path.slice('.overdrive'.length)})));
 if(JSON.stringify(actual)!==JSON.stringify(expected))throw new Error('Staged workspace contains changed or unexpected files; preserve journal for recovery');
}
async function publish(root,path,bytes,allowed=[]){
 await safeMkdir(root,dirname(path));
 if(existsSync(join(root,path))){direct(root,path,'isFile');if(![hash(bytes),...allowed].includes(hash(readFileSync(join(root,path)))))throw new Error('Migration publication file changed: '+path);}
 else {try{lstatSync(join(root,path));throw new Error('Expected direct migration publication path: '+path);}catch(error){if(error.code!=='ENOENT')throw error;}}
 // Rename publishes an independent file without following a linked destination.
 const staged=join(root,runner,'publish-'+randomUUID());await writeFile(staged,bytes,{flag:'wx'});await rename(staged,join(root,path));
}
async function withRunner(root,action){
 const path=join(root,runner);let held=false;
 try{
  try{await mkdir(path);held=true;}catch(e){if(e.code!=='EEXIST')throw e;direct(root,runner,'isDirectory');let owner;try{direct(root,runner+'/owner.json','isFile');owner=JSON.parse(readFileSync(join(path,'owner.json'),'utf8'));}catch{throw new Error('Inspect '+runner+'; interrupted migration lock has no valid owner. Preserve journal and remove this lock only after verifying no migration is running.');}
   if(!Number.isSafeInteger(owner.pid)||owner.pid<1)throw new Error('Invalid migration lock owner; inspect '+runner);
   try{process.kill(owner.pid,0);throw new Error('Another workspace migration is running');}catch(error){if(error.code!=='ESRCH')throw error;}
   // An atomic rename claim makes stale-owner recovery exclusive too.
   const claim=path+'.recovery';try{await mkdir(claim);}catch{throw new Error('Migration recovery is already in progress; inspect '+runner);}
   try{const again=JSON.parse(readFileSync(join(path,'owner.json'),'utf8'));if(again.nonce!==owner.nonce)throw new Error('Migration lock owner changed; retry');await rm(path,{recursive:true});await mkdir(path);held=true;}finally{await rm(claim,{recursive:true});}
  }
  await writeFile(join(path,'owner.json'),JSON.stringify({pid:process.pid,nonce:randomUUID()}),{flag:'wx'});
  return await action();
 }finally{if(held)await rm(path,{recursive:true});}
}
export async function migrateStorage(root,options={}){return withRunner(root,()=>migrate(root,options));}
async function migrate(root,{onProgress=()=>{}}={}){
 let state;
 if(present(root,gate))state=readJournal(root);
 else{
  const selected=selectedStorage(root);if(selected==='.hamon')return {status:existsSync(join(root,'.hamon'))?'current':'missing',root:'.hamon'};
  assertIdle(root);validateVersion(root);const files=inventory(root);assertUnique(files);state={schemaVersion:1,id:randomUUID(),phase:'copying',files};
  await writeFile(join(root,gate),JSON.stringify(state,null,2)+'\n',{flag:'wx'});
 }
 const stage='.hamon-stage-'+state.id,backup='.hamon-legacy-'+state.id,history='.hamon/migrations/'+state.id;
 if(state.phase==='copying'){
  try{
   assertIdle(root);if(JSON.stringify(inventory(root))!==JSON.stringify(state.files))throw new Error('Workspace changed during migration');
   await safeMkdir(root,stage);
   for(const row of state.files){const target=canonicalWorkspacePath(row.path).replace(/^\.hamon/,stage);await safeMkdir(root,dirname(target));if(present(root,target))direct(root,target,'isFile');await copyFile(join(root,row.path),join(root,target));await chmod(join(root,target),row.mode);}
   for(const directory of domainDirectories)await safeMkdir(root,stage+'/'+directory);
   verifyMapped(root,state.files,stage);
   state.phase='staged';await journal(root,state);await onProgress('staged');
  }catch(error){if(state.phase==='copying'){await rm(join(root,stage),{recursive:true,force:true});await rm(join(root,gate),{force:true});}throw error;}
 }
 if(state.phase==='staged'){
  verifyMapped(root,state.files,stage);
  if(existsSync(join(root,'.hamon')))throw new Error('Migration publication destination conflict');
  if(existsSync(join(root,'.overdrive'))){
   assertIdle(root);if(JSON.stringify(inventory(root))!==JSON.stringify(state.files))throw new Error('Workspace changed after staging; preserve journal for recovery');
   if(existsSync(join(root,backup)))throw new Error('Migration backup destination conflict');
   await rename(join(root,'.overdrive'),join(root,backup));await onProgress('source-renamed');
  }
  // A crash can occur between the source rename and journal update.
  if(JSON.stringify(inventory(root,backup))!==JSON.stringify(state.files))throw new Error('Migration backup changed; preserve journal for recovery');
  state.phase='source-moved';await journal(root,state);await onProgress('source-moved');
 }
 if(state.phase==='source-moved'){
  if(existsSync(join(root,'.overdrive')))throw new Error('Legacy workspace reappeared during migration');
  if(!existsSync(join(root,'.hamon')))await rename(join(root,stage),join(root,'.hamon'));
  else if(existsSync(join(root,stage)))throw new Error('Canonical publication conflict; preserve both directories');
  verifyMapped(root,state.files,'.hamon');
  state.phase='published';await journal(root,state);await onProgress('published');
 }
 if(state.phase==='published'){
  verifyMapped(root,state.files,'.hamon');
  await safeMkdir(root,history);
  if(existsSync(join(root,backup))){if(existsSync(join(root,history,'original')))throw new Error('Migration history destination conflict');await rename(join(root,backup),join(root,history,'original'));}
  if(JSON.stringify(inventory(root,history+'/original'))!==JSON.stringify(state.files))throw new Error('Migration history backup changed');
  state.phase='finalizing';await journal(root,state);
 }
 if(state.phase==='finalizing'){
  if(existsSync(join(root,'.overdrive')))throw new Error('Legacy workspace reappeared during migration');
  verifyFiles(root,state.files.filter(row=>row.path!=='.overdrive/workspace.json'),p=>canonicalWorkspacePath(p));
  if(JSON.stringify(inventory(root,history+'/original'))!==JSON.stringify(state.files))throw new Error('Migration history backup changed');
  await publish(root,history+'/manifest.json',JSON.stringify({...state,phase:'complete',preservedUnknown:unknownFiles(state.files),mapping:state.files.map(row=>({...row,to:canonicalWorkspacePath(row.path)}))},null,2)+'\n');
  await publish(root,'.hamon/workspace.json','{"schemaVersion":4}\n',state.files.filter(row=>row.path==='.overdrive/workspace.json').map(row=>row.sha256));await onProgress('marker-published');
  await rm(join(root,gate));return {status:'migrated',root:'.hamon',manifest:history+'/manifest.json',backup:history+'/original',files:state.files.length,preservedUnknown:unknownFiles(state.files)};
 }
 throw new Error('Unknown migration recovery state');
}
