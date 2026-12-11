// Draft shapes only. Supply real accepted IDs/proofs, approved commands and actual
// observed results. Canonical writers independently validate every binding.
export function csvMilestonePlan({milestoneId,id,roadmap,requirements,inventory,requirementId,caseId,directionId,command}){
 return {schemaVersion:1,kind:'milestone-plan',milestoneId,id,roadmap,requirements,inventory,
  document:[{heading:'Local CSV export',body:'Implement accepted UTC boundaries and preserve the existing export contract. Verify locally.'}],
  scope:['src','tests','docs'],
  quality:{checks:['CSV'],verifiers:{CSV:{command}},testPaths:['tests'],productionPaths:['src'],nonCodePaths:['docs'],testTargets:{CSV:{cases:{ids:[caseId],minimumPassed:1}}}},
  tddPolicy:{redVerifiers:[{checkId:'CSV',selectors:[]}],caseAssertions:[{caseId,checkId:'CSV',expected:true}]},
  obligations:[{id:'CSV-CONTRACT',outcome:'Accepted local CSV contract',requirementLinks:[{requirement:requirementId,criteria:[caseId],direction:directionId?[directionId]:[]}],scope:['src','tests'],checkIds:['CSV']}],
  initialTasks:[{id:'CSV-BOUNDARY',outcome:'Verify and implement inclusive UTC dates',owner:'Delivery',obligationIds:['CSV-CONTRACT'],scope:['src','tests'],dependencies:[],checkIds:['CSV'],estimateMinutes:40,verificationMode:'tdd'}],
  adjustmentPolicy:'bounded-v1',prerequisites:{},endpoint:{kind:'worktree',description:'Runnable local export for user manual testing'}};
}
export function milestoneBlueprint({milestoneId,plan,inventory,path,obligationIds,planned=false}){
 return {schemaVersion:1,kind:'milestone-architecture',phase:'implementation',milestoneId,plan,candidate:inventory,
  nodes:[{id:'CSV',kind:'component',title:'CSV export'},{id:'CSV-FILE',kind:'file',path,component:'CSV',...(planned?{status:'planned'}:{})}],edges:[],coverage:obligationIds};
}
export function milestoneObservation({state,taskId,candidate,checkId,command,outcome,exitCode,result,testSha256,failure}){
 const progress=state.tasks[taskId];
 return {schemaVersion:1,kind:'milestone-task-observation',milestoneId:state.milestoneId,taskId,epoch:progress.epoch,
  plan:state.governing.plan,taskSet:state.taskSet,baseline:progress.baseline,candidate,checkId,command,outcome,exitCode,result,testSha256,
  // For RED use an actual failed approved assertion:
  // {kind:'assertion',caseId,witnessId,path,expected:true,actual:false}
  ...(failure?{failure}:{})};
}
export function splitRemainingTask({set,previous,parentId,firstId,secondId,reason}){
 const parent=set.tasks.find(t=>t.id===parentId);if(!parent)throw new Error('Unknown task');
 // Preserve required checks/obligations; narrow scopes or dependencies further
 // only where the actual work permits. Supply a freshly read previous proof.
 return {...structuredClone(set),previous,reason,tasks:[...set.tasks,{...parent,id:firstId},{...parent,id:secondId,dependencies:[firstId]}],
  replacements:[...set.replacements,{from:parentId,children:[firstId,secondId]}],order:set.order.flatMap(id=>id===parentId?[firstId,secondId]:[id])};
}
