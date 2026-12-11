// @ts-check
import {canonicalWorkspacePath,storageRelative} from '../../overdrive/scripts/workspace-paths.mjs';
import {evidenceEntries} from '../../overdrive/scripts/render-review.mjs';
import {proof,repoJson,verifyProof} from '../../overdrive/scripts/repo-evidence.mjs';
import {readMilestoneRecord} from '../../overdrive/scripts/milestone-store.mjs';
import {readMilestonePlan,governingMilestonePlan} from '../../overdrive/scripts/milestone-plan.mjs';
import {readMilestone,eligibleMilestoneTasks} from '../../overdrive/scripts/milestone-execution.mjs';
import {readTaskSet,effectiveTasks} from '../../overdrive/scripts/milestone-tasks.mjs';
import {milestoneFromRoadmap} from '../../overdrive/scripts/milestone-roadmap.mjs';
import {readMilestoneArtifact,milestoneDesignDecisions} from '../../overdrive/scripts/milestone-artifacts.mjs';
import {verifyMilestoneBoundary,verifyMilestoneHandoff,milestoneQualityProjection} from '../../overdrive/scripts/milestone-quality.mjs';

const base='.hamon/delivery/milestone-plans';
const group=id=>JSON.stringify(['milestone',id]);
/** @returns {Promise<import('../ui/src/review-contracts').MilestoneReviewProjection>} */
export async function milestoneReviewData(root,warnings=[]){
 /** @type {import('../ui/src/review-contracts').MilestonePlanView[]} */
 const plan=[];
 /** @type {import('../ui/src/review-contracts').MilestoneSummary[]} */
 const milestones=[];
 const design=[],architecture=[],infrastructure=[];
 const states=new Map(),selections=new Map();
 for(const entry of await evidenceEntries(root,'.hamon/delivery/milestones',warnings))if(entry.isFile()&&entry.name.endsWith('.json')){
  const id=entry.name.slice(0,-5);
  try{const view=readMilestone(root,id);if(!view.state.governing){const {state}=view;milestones.push({unitKind:'milestone',milestoneId:id,state:view.stateProof,roadmap:storageRelative(root,state.roadmap?milestoneFromRoadmap(root,state.roadmap,id).roadmap.artifact.path:state.roadmapDraft?.path),stage:state.stage,status:state.status,owner:state.owner,next:state.next,eligibility:view.eligibility});continue;}if(!('plan' in view)||!('taskSet' in view))throw new Error('Governing milestone view is incomplete');states.set(id,view);selections.set(id,{state:view.state,approved:view.plan});const {state,eligibility}=view;
   milestones.push({unitKind:'milestone',milestoneId:id,state:view.stateProof,plan:storageRelative(root,state.governing.plan.path),roadmap:storageRelative(root,milestoneFromRoadmap(root,view.plan.plan.roadmap,id).roadmap.artifact.path),stage:state.stage,status:state.status,owner:state.owner,next:state.next,activeTask:state.activeTask,eligibility,taskSet:state.taskSet,progress:{done:effectiveTasks(view.taskSet).filter(t=>state.tasks[t.id]?.status==='done').length,total:effectiveTasks(view.taskSet).length},candidate:state.candidate});
  }catch(error){warnings.push('Milestone '+id+': '+error.message);let selected;try{const record=readMilestoneRecord(root,id);selected={state:record.state,approved:governingMilestonePlan(root,record.state,{historical:true}),issue:error.message};selections.set(id,selected);}catch{}milestones.push({unitKind:'milestone',milestoneId:id,status:'unverified',issue:error.message,plan:storageRelative(root,selected?.approved.source.path),stage:selected?.state.stage,owner:selected?.state.owner,next:'Resolve: '+error.message,roadmap:selected?storageRelative(root,milestoneFromRoadmap(root,selected.approved.plan.roadmap,id).roadmap.artifact.path):undefined});}
 }
 for(const milestone of await evidenceEntries(root,base,warnings))if(milestone.isDirectory())for(const revision of await evidenceEntries(root,base+'/'+milestone.name,warnings))if(revision.isDirectory()){
  const folder=base+'/'+milestone.name+'/'+revision.name,path=storageRelative(root,folder+'/plan.json');
  for(const entry of await evidenceEntries(root,folder+'/artifacts/milestone-design',warnings))if(entry.isFile()&&entry.name.endsWith('.json')){
   const artifactPath=storageRelative(root,folder+'/artifacts/milestone-design/'+entry.name);
   try{const artifact=proof(root,artifactPath),data=readMilestoneArtifact(root,artifact),accepted=milestoneFromRoadmap(root,data.roadmap,data.milestoneId),nodes=(data.nodes??[]).map(n=>({...n,name:n.title??n.id}));
    const decision=milestoneDesignDecisions(root,artifact).head?.data;
    design.push({id:artifactPath,unitKind:'milestone',milestoneId:data.milestoneId,version:revision.name+' Design',group:group(data.milestoneId),label:accepted.milestone.title,governingRoadmap:storageRelative(root,accepted.roadmap.artifact.path),governingPlan:path,system:{nodes,edges:data.edges??[]},nodes,body:data.document.map(s=>'## '+s.heading+'\n\n'+s.body).join('\n\n'),fields:{Milestone:data.milestoneId,Plan:data.planId},artifact:artifactPath+' · '+artifact.sha256,status:decision?.outcome==='approved'?'Approved':decision?.outcome==='changes-requested'?'Changes requested':'In review',kind:decision?.outcome==='approved'?'positive':'attention',decision:decision?[decision.outcome,decision.by,decision.reference].join(' · '):undefined,decisionRecord:decision});
   }catch(error){warnings.push(artifactPath+': '+error.message);}
  }
  try{
   const source=proof(root,path),read=readMilestonePlan(root,source),p=read.plan,view=states.get(p.milestoneId),selected=selections.get(p.milestoneId),current=selected?.state.governing.plan.sha256===source.sha256,progressCurrent=current&&!!view;
   const accepted=milestoneFromRoadmap(root,p.roadmap,p.milestoneId);let approved;
   try{approved=governingMilestonePlan(root,{milestoneId:p.milestoneId,governing:{plan:source,approval:proof(root,folder+'/approval.json')}},{historical:true});}catch(error){if(error.code!=='ENOENT')warnings.push(path+': '+error.message);}
   const set=progressCurrent?view.taskSet:undefined,eligibility=progressCurrent?view.eligibility:{ready:[],blocked:[]};
   const executionTasks=(set?effectiveTasks(set):p.initialTasks).map(task=>({...task,...(progressCurrent?view.state.tasks[task.id]:{status:current?'unverified':'todo',tddPhase:'not-started'}),active:progressCurrent&&view.state.activeTask?.id===task.id,eligible:eligibility.ready.some(r=>r.taskId===task.id),hold:eligibility.blocked.find(r=>r.task.taskId===task.id)}));
   let qualityView={};if(progressCurrent&&view.state.candidate)try{qualityView=milestoneQualityProjection(root,view.state);}catch(error){qualityView={qualityStatus:'Unverified',qualityReadiness:error.message};warnings.push(path+': '+error.message);}
   const status=approved?'Approved':'Draft',body=p.document.map(s=>'## '+s.heading+'\n\n'+s.body).join('\n\n');
   plan.push({id:path,unitKind:'milestone',milestoneId:p.milestoneId,version:p.id,group:group(p.milestoneId),label:accepted.milestone.title,status,kind:approved?'positive':'attention',...(approved?{approvalState:current?'current':'previous',approval:JSON.parse(verifyProof(root,approved.approval)).by}:{}),governingRoadmap:storageRelative(root,accepted.roadmap.artifact.path),requirements:p.requirements,source:path+' · '+source.sha256,sourceProof:source,artifact:path+' · '+source.sha256,termsSha256:read.termsSha256,body,scope:p.scope,obligations:p.obligations,executionTasks,executionVerified:!current||progressCurrent,taskSet:progressCurrent?view.state.taskSet:undefined,replacements:set?.replacements??[],taskHistory:set?.tasks.map(task=>({...task,...view.state.tasks[task.id],superseded:set.replacements.some(group=>group.from===task.id)}))??[],activeTask:progressCurrent?view.state.activeTask:undefined,milestoneStage:current?selected.state.stage:undefined,candidate:progressCurrent?view.state.candidate:undefined,readiness:current?(view?(view.state.status==='paused'?'Paused':view.state.status==='blocked'||!view.eligibility.ready.length&&view.eligibility.blocked.length?'Blocked':view.state.stage==='done'?'Complete':view.state.stage==='handoff'?'Local testing pending':view.state.stage==='plan'?'Ready to implement':'In delivery'):'Blocked'):approved?'Historical':'Awaiting approval',readinessReason:current?(view?.state.next??selected.issue):'Review this exact plan before execution',fields:{'Plan text':body,Milestone:p.milestoneId,Scope:p.scope.join('\n'),Outcome:accepted.milestone.outcome,Endpoint:p.endpoint.description,'Task adjustment policy':p.adjustmentPolicy,'Workflow verification':qualityView.verificationSummary},testCases:p.quality.checks.map(/** @returns {import('../ui/src/review-contracts').CheckView} */ id=>({name:id,status:'Planned',detail:[...Object.entries(p.quality.verifiers[id]).map(([kind,value])=>kind+' · '+value),...Object.entries(p.quality.testTargets?.[id]??{}).map(([kind,target])=>kind+' · '+target.ids.join(', ')+' · minimum '+target.minimumPassed)].join('\n')})),designArtifact:p.design?.artifact,...qualityView});
   for(const kind of ['milestone-architecture','milestone-infrastructure'])for(const entry of await evidenceEntries(root,folder+'/artifacts/'+kind,warnings))if(entry.isFile()&&entry.name.endsWith('.json')){
    const artifactPath=storageRelative(root,folder+'/artifacts/'+kind+'/'+entry.name);try{
     const artifact=proof(root,artifactPath),data=readMilestoneArtifact(root,artifact),tab=kind.slice(10),nodes=(data.nodes??[]).map(n=>({...n,name:n.title??n.id,summary:n.summary??'',state:n.status??'Recorded'}));
     const projected={id:artifactPath,unitKind:'milestone',milestoneId:p.milestoneId,version:entry.name.slice(0,8),group:group(p.milestoneId),label:accepted.milestone.title,plan:p.id,governingPlan:path,governingRoadmap:storageRelative(root,accepted.roadmap.artifact.path),requirements:p.requirements,phase:data.phase,nodes,edges:data.edges??[],coverage:data.coverage??[],body:data.document?.map(s=>'## '+s.heading+'\n\n'+s.body).join('\n\n'),fields:{Milestone:p.milestoneId,Plan:p.id},source:artifactPath+' · '+artifact.sha256,artifact:artifactPath+' · '+artifact.sha256,status:'Recorded',kind:'neutral',qualityCandidate:data.candidate?.sha256};
     if(progressCurrent&&data.phase==='candidate'&&canonicalWorkspacePath(view.state[tab]?.path)===canonicalWorkspacePath(artifactPath)){Object.assign(projected,qualityView);projected.fields['Workflow verification']=qualityView.verificationSummary;}
     if(tab==='design'){projected.system={nodes,edges:data.edges??[],fields:projected.fields};design.push(projected);}else if(tab==='architecture')architecture.push(projected);else infrastructure.push(projected);
    }catch(error){warnings.push(artifactPath+': '+error.message);}
   }
  }catch(error){if(error.code==='ENOENT')continue;warnings.push(path+': '+error.message);plan.push({id:path,unitKind:'milestone',milestoneId:milestone.name,version:revision.name,group:group(milestone.name),label:milestone.name,status:'Unverified',kind:'attention',issue:error.message,fields:{Issue:error.message}});}
 }
 plan.sort((a,b)=>a.milestoneId.localeCompare(b.milestoneId)||b.version.localeCompare(a.version,undefined,{numeric:true}));
 let guardrail;try{guardrail=repoJson(root,'.hamon/runtime/guardrail.json');}catch{}
 const unfinished=milestones.filter(m=>(m.status!=='unverified'||m.plan)&&m.stage!=='done'),guarded=guardrail?.unitKind==='milestone'?unfinished.find(m=>m.milestoneId===guardrail.milestoneId):undefined;
 const active=unfinished.filter(m=>m.activeTask),currentMilestone=guarded??(active.length===1?active[0]:unfinished.length===1?unfinished[0]:null);
 if(!currentMilestone&&unfinished.length>1)warnings.push('Multiple unfinished milestones; select an exact milestone plan to continue');
 return {plan,milestones,currentMilestone,design,architecture,infrastructure};
}
