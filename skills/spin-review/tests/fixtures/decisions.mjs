import {requirementsFixture} from '../../../overdrive/tests/fixtures/requirements.mjs';
import {execFileSync} from 'node:child_process';
import {writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {capture,repoJson,proof} from '../../../overdrive/scripts/evidence.mjs';
import {updateReviewRecords} from '../../../overdrive/scripts/review-records.mjs';
import {saveRoadmapAcceptance} from '../../../overdrive/scripts/roadmap-state.mjs';
export async function deliveryFixture(t,{design=false}={}){
 const f=await requirementsFixture(t);const root=f.root;execFileSync('git',['init','-q','--template='],{cwd:root});
 const write=(path,value)=>{mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),typeof value==='string'?value:JSON.stringify(value));};
 write('docs/readme.md','# Local CSV\n');
 const rule={title:'Review',applies:'Delivery',pass:'Check local documentation',evidence:'Observed results',decider:'Owner',onFail:'Revise'};
 const model={schemaVersion:1,title:'Local CSV',summary:'Document local use',version:'R1',state:'proposed',git:{endpoint:'worktree',state:'agreed'},scope:{in:['Local docs'],out:[]},requirements:f.binding,requirementScope:{included:['CASE-111111111111'],excluded:[],direction:['DIR-111111111111']},tasks:[{id:'T1',title:'Local use',summary:'Document CSV',owner:'Owner',priority:'normal',status:'ready',dependencies:[],acceptance:['Local docs'],requirementLinks:[{requirement:'REQ-111111111111',criteria:['CASE-111111111111'],direction:['DIR-111111111111']}]}],decisions:[],gates:{approve:design?[{...rule,id:'design-review',designApproval:true,tasks:['T1']}]:[rule],quality:[rule]}};
 write('roadmap.json',model);const saved=await updateReviewRecords(root,['roadmap','local','draft','roadmap.json']);
 async function makePlan(){
  const accepted=existsSync(join(root,'.overdrive/evidence/roadmap-review/local/R1-approval.json'))?{roadmap:repoJson(root,'.overdrive/evidence/roadmap-review/local/R1-approval.json')}:await saveRoadmapAcceptance(root,saved.artifact.path,{by:'Owner',reference:'Synthetic owner accepts roadmap',sha256:saved.source.sha256,artifactSha256:saved.artifact.sha256});
  const record={schemaVersion:6,task:'T1',roadmap:accepted.roadmap,inventory:capture(root,['docs'],undefined,'git-blob-v2'),plan:{id:'P1',scope:['docs'],endpoint:'local worktree',endpointKind:'worktree',requirements:f.binding},quality:{checks:['review'],verifiers:{review:{reviewer:'Owner'}},testPaths:[],productionPaths:[],nonCodePaths:['docs']}};
  write('plan.json',{expected:null,document:[{heading:'Behavior',body:'Document local CSV use; run the declared review.'}],record});
  const plan=await updateReviewRecords(root,['plan','plan.json']);return {...plan,record:repoJson(root,plan.path)};
 }
 return {...f,write,model,saved,makePlan};
}
