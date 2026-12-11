import assert from 'node:assert/strict';
import {test} from 'node:test';
import {writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {requirementsFixture} from './fixtures/requirements.mjs';
import {updateReviewRecords} from '../scripts/review-records.mjs';
import {capture,proof,reviewedTermsDigest,termsDigest,checkApprovals} from '../scripts/evidence.mjs';
import {checkedApproval,checkedCandidate,quality} from '../scripts/workflow.mjs';
async function fixture(t,{legacy=false,schema=6}={}){
 const f=await requirementsFixture(t);execFileSync('git',['init','-q','--template='],{cwd:f.root});
 const rule={title:'Verify',applies:'All work',pass:'All checks',evidence:'Actual tests',decider:'Owner',onFail:'Keep stage'};
 const task={id:'T1',title:'CSV',summary:'Filter dates',owner:'Owner',priority:'normal',status:'ready',dependencies:[],acceptance:['Include end day']};
 const m={title:'CSV',summary:'Deliver dates',version:'R1',state:'proposed',git:{endpoint:'worktree',state:'proposed'},scope:{in:['Dates'],out:[]},tasks:[task],decisions:[],gates:{approve:[rule],quality:[rule]}};
 if(!legacy){m.schemaVersion=1;m.requirements=f.binding;m.requirementScope={included:['CASE-111111111111'],excluded:[],direction:['DIR-111111111111']};task.requirementLinks=[{requirement:'REQ-111111111111',criteria:['CASE-111111111111'],direction:['DIR-111111111111']}];}
 writeFileSync(join(f.root,'model.json'),JSON.stringify(m));const saved=await updateReviewRecords(f.root,['roadmap','csv','draft','model.json']);
 writeFileSync(join(f.root,'plan.md'),'# Exact CSV task plan\n');
 const record={schemaVersion:schema,task:'T1',roadmap:{id:'R1',source:saved.source,artifact:saved.artifact,approval:{by:'Owner',reference:'Roadmap accepted',sha256:saved.source.sha256,artifactSha256:saved.artifact.sha256}},plan:{id:'P1',source:proof(f.root,'plan.md'),scope:['src','tests'],endpoint:'uncommitted worktree',endpointKind:'worktree'},inventory:capture(f.root,['src','tests'],undefined,'git-blob-v2'),quality:{checks:['verify'],verifiers:{verify:{command:'node --test'}},testPaths:[],productionPaths:[]}};
 if(!legacy&&schema>=6)record.plan.requirements=f.binding;
 if(legacy&&schema>=6)record.plan.requirementsMode='legacy-roadmap';
 const approve=()=>{record.plan.approval={by:'Owner',reference:'Exact plan accepted',sha256:record.plan.source.sha256,roadmapSha256:record.roadmap.source.sha256,termsSha256:reviewedTermsDigest(f.root,record)};};
 return {...f,record,approve};
}
test('schema downgrade cannot omit the requirements of a handoff-based roadmap',async t=>{
 const f=await fixture(t,{schema:5});assert.throws(()=>f.approve(),/requirements|schema.*6/i);
});
test('schema 6 approval binds both requirements proofs and prevents legacy-mode substitution',async t=>{
 const f=await fixture(t);f.approve();assert.equal(checkApprovals(f.root,f.record).task,'T1');
 const original=readFileSync(join(f.root,f.revision.path));writeFileSync(join(f.root,f.revision.path),'{}');
 for(const run of [()=>checkApprovals(f.root,f.record),()=>checkedApproval(f.root,f.record),()=>checkedCandidate(f.root,f.record),()=>quality(f.root,f.record,[])])assert.throws(run,/stale.*source|requirements/i);
 writeFileSync(join(f.root,f.revision.path),original);assert.equal(checkApprovals(f.root,f.record).task,'T1');
 f.record.plan.requirementsMode='legacy-roadmap';delete f.record.plan.requirements;assert.throws(()=>f.approve(),/legacy|requirements/i);
});
test('requirements acceptance substitution invalidates approved plan terms',async t=>{
 const f=await fixture(t);f.approve();f.record.plan.requirements={...f.binding,acceptance:{...f.binding.acceptance,sha256:'0'.repeat(64)}};assert.throws(()=>checkApprovals(f.root,f.record),/requirements|stale|matching/i);
});
test('new legacy continuation uses explicit mode while historical schema 2 remains supported',async t=>{
 const old=await fixture(t,{legacy:true,schema:2});old.approve();assert.equal(checkApprovals(old.root,old.record).schemaVersion,2);
 const prior=old.record.plan.approval.termsSha256;assert.equal(reviewedTermsDigest(old.root,old.record),prior);
 const current=await fixture(t,{legacy:true});current.approve();assert.equal(checkApprovals(current.root,current.record).schemaVersion,6);
 delete current.record.plan.requirementsMode;assert.throws(()=>current.approve(),/requirements|legacy/i);
});

test('historical schema 2 terms retain the independently captured digest',()=>{
 const record={schemaVersion:2,task:'T1',roadmap:{id:'R1'},plan:{id:'P1',scope:['src'],endpoint:'worktree',endpointKind:'worktree'},inventory:{format:'git-blob-v2',base:null,scope:['src'],files:[]},quality:{checks:['verify'],verifiers:{verify:{command:'node --test'}},testPaths:[],productionPaths:[]}};
 assert.equal(termsDigest(record),'1681b38b237f22f93c2f308b4d160f1f04cf0d8e0a2cf2919a3bda32614c5d62');
});
