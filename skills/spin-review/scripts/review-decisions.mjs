import {sameWorkspaceValue,canonicalWorkspacePath} from '../../overdrive/scripts/workspace-paths.mjs';
import {workspaceLockFolder,assertStorageWritable,workspaceJoin} from '../../overdrive/scripts/workspace-paths.mjs';
import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {directories,evidenceEntries,writeReview,directFile} from '../../overdrive/scripts/render-review.mjs';
import {repoJson,sha256,proof} from '../../overdrive/scripts/repo-evidence.mjs';
import {requireWritableWorkspace} from '../../overdrive/scripts/workspace-layout.mjs';
import {applyReviewAction,prepareReviewAction,recoverReviewAction,ReviewError} from './review-actions.mjs';
import {auditOperation} from './review-page.mjs';
import {refreshWorkspaceReview} from './workspace-review.mjs';
export const decisionFolder='.hamon/evidence/review-decisions';
const safe=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9._-]{0,119}$/i.test(value);
const stable=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
function validate(request){
  if(!request||Object.keys(request).sort().join(',')!=='actionId,by,comment,expected,requestId,schemaVersion'||request.schemaVersion!==1||!safe(request.requestId)||typeof request.actionId!=='string'||typeof request.by!=='string'||!request.by.trim()||typeof request.comment!=='string'||!request.comment.trim()||request.comment.length>8192||!request.expected||typeof request.expected!=='object')throw new ReviewError('Invalid structured decision request',400);
}
async function locked(root,key,action){
  const scratch=await directories(root,workspaceLockFolder(root),true);const lock=join(scratch,'.central-review-lock-'+sha256(key));const nonce=randomUUID();
  async function acquire(){try{await mkdir(lock);return true;}catch(e){if(e.code!=='EEXIST')throw e;return false;}}
  if(!await acquire()){
    const guard=lock+'.takeover';let held=false;
    try{
      await mkdir(guard);held=true;
      const owner=JSON.parse(await readFile(join(lock,'owner.json'),'utf8'));
      if(!Number.isSafeInteger(owner.pid)||typeof owner.nonce!=='string')throw new ReviewError('Inspect the interrupted decision lock before retrying',409);
      try{process.kill(owner.pid,0);throw new ReviewError('Another decision is in progress for this target',409);}catch(e){if(e.code!=='ESRCH')throw e;}
      const again=JSON.parse(await readFile(join(lock,'owner.json'),'utf8'));if(again.nonce!==owner.nonce)throw new ReviewError('Decision lock changed; retry',409);
      const stale=lock+'.stale-'+nonce;await rename(lock,stale);await rm(stale,{recursive:true});
      if(!await acquire())throw new ReviewError('Another decision update won the retry',409);
    }catch(e){if(e.code==='EEXIST'||e.code==='ENOENT')throw new ReviewError('Decision recovery is in progress; retry',409);throw e;}
    finally{if(held)await rm(guard,{recursive:true});}
  }
  try{assertStorageWritable(root);await writeFile(join(lock,'owner.json'),JSON.stringify({pid:process.pid,nonce}),{flag:'wx'});return await action();}finally{let owner;try{owner=JSON.parse(await readFile(join(lock,'owner.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}if(!owner||owner.nonce===nonce)await rm(lock,{recursive:true});}
}
export async function submitReviewDecision(root,request){
  validate(request);await requireWritableWorkspace(root);
  const digest=sha256(stable(request));const folder=decisionFolder+'/'+request.requestId;const input=folder+'/request.json';const output=folder+'/result.json';
  // The request lock prevents conflicting IDs on different target locks.
  return locked(root,'request/'+request.requestId,()=>locked(root,'target/'+canonicalWorkspacePath(request.expected.target?.path),async()=>{
    let intent;try{intent=repoJson(root,input);}catch(e){if(e.code!=='ENOENT')throw e;}
    if(intent&&(intent.payloadSha256!==digest||!isDeepStrictEqual(intent.request,request)))throw new ReviewError('Request ID already belongs to a different decision payload',409);
    let action=intent?.action;
    let result=intent&&await recoverReviewAction(root,action,request,input);
    const reused=Boolean(result);
    if(!result){
      action=await prepareReviewAction(root,request.actionId);
      if(!sameWorkspaceValue(action.expected,request.expected))throw new ReviewError('The reviewed target or terms changed. Reload and review before deciding.',409);
      if(action.owner!==request.by)throw new ReviewError('Decision must be submitted by the named owner: '+(action.owner??'unassigned'),403);
      if(!action.eligible)throw new ReviewError(action.reason??'Decision prerequisites are not ready',422);
      if(intent&&!['kind','domain','owner','expected'].every(key=>sameWorkspaceValue(intent.action[key],action[key])))throw new ReviewError('Interrupted target changed; inspect its decision before retrying',409);
      await directories(root,folder,true);await directFile(workspaceJoin(root,input));
      if(!intent)await writeReview(workspaceJoin(root,input),JSON.stringify({schemaVersion:1,payloadSha256:digest,request,action},null,2)+'\n');
      result=await applyReviewAction(root,action,request,input);
      const verified=await recoverReviewAction(root,action,request,input);
      if(!verified)throw new ReviewError('Canonical decision save could not be verified; inspect this request before retrying',409);
      result={...result,...verified};
    }
    const saved={requestId:request.requestId,status:'recorded',result,proofs:[proof(root,input)],auditWarnings:result.auditWarnings??[],reused};
    await directories(root,folder,true);await directFile(workspaceJoin(root,output));
    if(!await directFile(workspaceJoin(root,output)))await writeReview(workspaceJoin(root,output),JSON.stringify({...saved,reused:false},null,2)+'\n');
    const audit=await auditOperation('Central Review audit refresh',()=>refreshWorkspaceReview(root));
    return {...saved,auditWarnings:[...saved.auditWarnings,...(audit.auditWarnings??[])]};
  }));
}
export async function readReviewDecisions(root){
  const records=[];
  for(const entry of await evidenceEntries(root,decisionFolder,[]))if(entry.isDirectory()&&safe(entry.name))try{
    const intent=repoJson(root,decisionFolder+'/'+entry.name+'/request.json');let result;
    try{result=repoJson(root,decisionFolder+'/'+entry.name+'/result.json');}catch(e){if(e.code!=='ENOENT')throw e;}
    records.push({id:entry.name,kind:intent.action.kind,domain:intent.action.domain,title:intent.action.title,target:intent.action.target,by:intent.request.by,comment:intent.request.comment,status:result?'recorded':'pending',feedback:result?.result?.feedback});
  }catch(e){records.push({id:entry.name,status:'unverified',issue:e.message});}
  return records;
}
