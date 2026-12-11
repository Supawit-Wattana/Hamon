import {sameWorkspaceValue as isDeepStrictEqual, workspaceJoin} from '../../overdrive/scripts/workspace-paths.mjs';
import {readFileSync} from 'node:fs';
import {mkdtemp,writeFile,link,rm} from 'node:fs/promises';
import {join} from 'node:path';

import {harnessAdapter,specialistRoles} from './delegation-harnesses.mjs';
import {sha256,readRepoFile,assertText} from '../../overdrive/scripts/repo-evidence.mjs';
import {directories} from '../../overdrive/scripts/render-review.mjs';
import {withRevisionLock} from '../../overdrive/scripts/review-revisions.mjs';
import {requireWritableWorkspace} from '../../overdrive/scripts/workspace-layout.mjs';

function keys(value,allowed){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!allowed.includes(key)))throw new Error('Unknown onboarding field; live available/verified claims cannot be configured');}
function text(value,label){assertText(value,label);if(value.length>512||/[\0\r\n]/.test(value))throw new Error('Invalid '+label);return value;}
export function validateMapping(input,agent){
 keys(input,['schemaVersion','backend','workers','operations']);if(input.schemaVersion!==1)throw new Error('Unsupported mapping schemaVersion');
 const adapter=harnessAdapter(agent);
 if(adapter.backendRequired&&!input.backend)throw new Error('Identify the Pi delegation backend first');
 if(input.backend){keys(input.backend,['tool','implementation']);text(input.backend.tool,'native delegation tool');text(input.backend.implementation,'delegation backend implementation');}
 keys(input.workers,specialistRoles);
 for(const role of specialistRoles){const worker=input.workers[role];if(!worker)throw new Error('Map role '+role+' or mark it unsupported');
  if(worker.status==='unsupported'){keys(worker,['status','reason']);text(worker.reason,'unsupported role reason');continue;}
  keys(worker,['worker','skills','context']);text(worker.worker,'existing native worker');
  if(!Array.isArray(worker.skills)||!worker.skills.length||new Set(worker.skills).size!==worker.skills.length||worker.skills.some(s=>!/^[a-z][a-z0-9-]*$/.test(s)))throw new Error('List required worker skills');
  if(!['fresh','inherit','native-resume'].includes(worker.context))throw new Error('Select a supported context mapping');
 }
 if(input.operations){keys(input.operations,['worker']);text(input.operations.worker,'operations owner');}
 return structuredClone(input);
}
export function mappingPath(agent,scope){return '.hamon/coordination/workers/'+agent+'-'+scope+'.mapping.json';}
export function inspectMapping(root,agent,profile,scope){
 const path=mappingPath(agent,scope);try{const raw=readRepoFile(root,path),record=JSON.parse(raw);keys(record,['schemaVersion','kind','agent','profile','scope','adapterVersion','mapping']);
  if(record.schemaVersion!==1||record.kind!=='hamon-worker-mapping'||record.agent!==agent||record.profile!==profile||record.scope!==scope||record.adapterVersion!==harnessAdapter(agent).adapterVersion)throw new Error('Mapping scope/version conflict');
  validateMapping(record.mapping,agent);return {path,status:'configured',sha256:sha256(raw),record};
 }catch(e){if(e.code==='ENOENT')return {path,status:'missing',sha256:null};return {path,status:'conflict',sha256:null};}
}
export function previewMapping(root,{agent,profile,scope},filename){
 const proposed=validateMapping(JSON.parse(readFileSync(filename,'utf8')),agent),existing=inspectMapping(root,agent,profile,scope);
 if(existing.status==='conflict')throw new Error('Mapping conflict at '+existing.path);
 const record={schemaVersion:1,kind:'hamon-worker-mapping',agent,profile,scope,adapterVersion:harnessAdapter(agent).adapterVersion,mapping:proposed};
 if(existing.record&&!isDeepStrictEqual(existing.record,record))throw new Error('Existing mapping needs explicit reconciliation; conflicting records are preserved');
 return {proposed,record,path:existing.path,preview:sha256(JSON.stringify([root,record,existing.sha256])),available:'unknown',verified:'unverified'};
}
export async function applyMapping(root,selection,filename,confirmed){
 await requireWritableWorkspace(root);
 return withRevisionLock(root,'worker-mapping/'+selection.scope,async()=>{
  const preview=previewMapping(root,selection,filename);if(confirmed!==preview.preview)throw new Error('Exact current mapping preview confirmation required');
  const existing=inspectMapping(root,selection.agent,selection.profile,selection.scope);
  if(existing.record&&isDeepStrictEqual(existing.record,preview.record))return preview;
  const parent=await directories(root,'.hamon/coordination/workers',true),temp=await mkdtemp(join(parent,'.mapping-'));
  try{
   const staged=join(temp,'mapping.json');await writeFile(staged,JSON.stringify(preview.record,null,2)+'\n',{flag:'wx'});
   try{await link(staged,workspaceJoin(root,preview.path));}catch(e){if(e.code!=='EEXIST')throw e;const actual=inspectMapping(root,selection.agent,selection.profile,selection.scope);if(!actual.record||!isDeepStrictEqual(actual.record,preview.record))throw new Error('Mapping conflict during publication; existing bytes preserved');}
  }finally{await rm(temp,{recursive:true,force:true});}
  return preview;
 });
}
