import {workspaceProofKey} from './workspace-paths.mjs';
import {canonicalWorkspacePath, sameWorkspaceValue as same, workspaceJoin} from './workspace-paths.mjs';
import {readdirSync} from 'node:fs';
import {join} from 'node:path';
import {proof,repoJson} from './repo-evidence.mjs';
import {withRevisionLock} from './review-revisions.mjs';

import {recordId,wholeProof,within,distinct,text} from './milestone-model.mjs';
import {readMilestonePlan,milestonePlanFolder} from './milestone-plan.mjs';
import {milestoneFromRoadmap} from './milestone-roadmap.mjs';
import {verifyLocalCandidate} from './local-candidate.mjs';
import {verifyProof,sha256} from './repo-evidence.mjs';
import {stableBytes} from './milestone-store.mjs';
import {immutableBytes,immutableJson} from './requirements-evidence.mjs';
import {requireWritableWorkspace} from './workspace-layout.mjs';

export function validateMilestoneArtifact(root,data,{approved,candidate,phase,kind}={}){
 if(kind&&data.kind!==kind)throw new Error('Expected artifact kind '+kind);
 if(data.schemaVersion!==1||!['milestone-design','milestone-architecture','milestone-infrastructure'].includes(data.kind))throw new Error('Unknown typed milestone artifact');
 recordId(data.milestoneId);
 if(data.kind==='milestone-design'){
  recordId(data.planId);milestoneFromRoadmap(root,wholeProof(data.roadmap),data.milestoneId);
  if(!data.document?.length)throw new Error('Design document required');
  for(const section of data.document){text(section.heading);text(section.body);}
  if(data.sourceProof)verifyProof(root,wholeProof(data.sourceProof));return data;
 }
 const plan=approved?.plan??readMilestonePlan(root,wholeProof(data.plan)).plan;
 if(data.milestoneId!==plan.milestoneId||approved&&!same(data.plan,approved.source)||candidate&&!same(data.candidate,candidate)||phase&&data.phase!==phase)throw new Error('Milestone artifact plan/candidate/phase differs');
 const inventory=verifyLocalCandidate(root,wholeProof(data.candidate));
 if(data.kind==='milestone-infrastructure'){
  if(!data.document?.length)throw new Error('Infrastructure document required');
  for(const section of data.document){text(section.heading);text(section.body);}
 }else{
  if(!['implementation','candidate'].includes(data.phase)||!Array.isArray(data.nodes)||!data.nodes.length)throw new Error('Architecture phase and graph required');
  const ids=distinct(data.nodes.map(n=>recordId(n.id)),'architecture nodes'),components=new Set(data.nodes.filter(n=>n.kind==='component').map(n=>n.id));
  if(!components.size)throw new Error('Architecture needs an owning component');
  for(const node of data.nodes){if(node.kind==='file'){if(!components.has(node.component)||!within(node.path,plan.scope))throw new Error('Unowned or out-of-scope architecture file');const found=inventory.files.some(f=>canonicalWorkspacePath(f.path)===node.path);if(!found&&!(data.phase==='implementation'&&node.status==='planned'))throw new Error('Architecture file differs from retained candidate');}else if(node.kind!=='component')throw new Error('Unknown architecture node kind');}
  if(!Array.isArray(data.edges)||data.edges.some(e=>!ids.includes(e.from)||!ids.includes(e.to)))throw new Error('Invalid architecture edges');
 }
 if(plan.obligations.some(o=>!data.coverage?.includes(o.id)))throw new Error('Artifact leaves obligations uncovered');return data;
}
export function readMilestoneArtifact(root,reference,context){return validateMilestoneArtifact(root,JSON.parse(verifyProof(root,wholeProof(reference))),context);}
export async function saveMilestoneArtifact(root,input){
 await requireWritableWorkspace(root,{unitKind:'milestone'});const data=validateMilestoneArtifact(root,input),planId=data.planId??readMilestonePlan(root,data.plan).plan.id;
 const bytes=stableBytes(data),path=milestonePlanFolder(data.milestoneId,planId)+'/artifacts/'+data.kind+'/'+sha256(bytes)+'.json';
 return {artifact:await immutableBytes(root,path,bytes),reused:false,href:'.hamon/review/index.html#'+data.kind.slice(10)+'?revision='+encodeURIComponent(path)};
}
export function milestoneDesignDecisions(root,artifact){
 const design=readMilestoneArtifact(root,artifact);if(design.kind!=='milestone-design')throw new Error('Choose the exact milestone Design');
 const accepted=milestoneFromRoadmap(root,design.roadmap,design.milestoneId),owners=new Set(accepted.model.gates.approve.filter(r=>r.designApproval&&(!r.milestones.length||r.milestones.includes(design.milestoneId))).map(r=>r.decider));
 const folder=milestonePlanFolder(design.milestoneId,design.planId)+'/design-decisions';let names=[];try{names=readdirSync(workspaceJoin(root,folder));}catch(error){if(error.code!=='ENOENT')throw error;}
 const records=names.filter(n=>n.endsWith('.json')).map(name=>{const path=folder+'/'+name,data=repoJson(root,path);return {data,proof:proof(root,path)};}).filter(r=>r.data.designSha256===artifact.sha256);
 const next=new Map();for(const record of records){const data=record.data;if(data.kind!=='milestone-design-decision'||data.milestoneId!==design.milestoneId||owners.size!==1||!owners.has(data.by)||!data.reference||!['approved','changes-requested'].includes(data.outcome))throw new Error('Unverified canonical Design decision');const key=data.previous?workspaceProofKey(wholeProof(data.previous)):'root';if(next.has(key))throw new Error('Forked Design decision history');next.set(key,record);}
 const history=[];let current=next.get('root');while(current){if(history.includes(current))throw new Error('Circular Design decisions');history.push(current);current=next.get(workspaceProofKey(current.proof));}
 if(history.length!==records.length)throw new Error('Broken Design decision history');return {design,owner:owners.size===1?[...owners][0]:undefined,head:history.at(-1)??null,history};
}
export async function recordMilestoneDesignDecision(root,path,input){
 await requireWritableWorkspace(root,{unitKind:'milestone'});const artifact={path,sha256:input.designSha256};verifyProof(root,wholeProof(artifact));recordId(input.requestId);text(input.reference,'actual Design decision');
 return withRevisionLock(root,'milestone-design/'+artifact.sha256,async()=>{
  const state=milestoneDesignDecisions(root,artifact),data=state.design;if(input.by!==state.owner||!state.owner)throw new Error('Design requires its named reviewer');if(!['approved','changes-requested'].includes(input.outcome))throw new Error('Invalid Design outcome');
  const destination=milestonePlanFolder(data.milestoneId,data.planId)+'/design-decisions/'+input.requestId+'.json';let existing;try{existing=repoJson(root,destination);}catch(error){if(error.code!=='ENOENT')throw error;}
  if(existing){if(existing.by!==input.by||existing.reference!==input.reference||existing.outcome!==input.outcome||existing.designSha256!==artifact.sha256||(existing.previous?.sha256??null)!==input.expected)throw new Error('Conflicting Design decision request');if(state.head.data.outcome==='changes-requested'&&input.outcome==='approved')throw Object.assign(new Error('Canonical Design rejection supersedes the approval'),{status:409});return {artifact:proof(root,destination),reused:true};}
  if((state.head?.proof.sha256??null)!==input.expected)throw new Error('Design decision changed. Review the current decision before saving');
  const decision=await immutableJson(root,destination,{schemaVersion:1,kind:'milestone-design-decision',milestoneId:data.milestoneId,designSha256:artifact.sha256,previous:state.head?.proof??null,outcome:input.outcome,by:input.by,reference:input.reference});return {artifact:decision,reused:false};
 });
}
