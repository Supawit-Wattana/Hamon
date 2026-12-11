import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {requirementsFixture} from './requirements.mjs';
import {updateReviewRecords} from '../../scripts/review-records.mjs';
import {reviewedTermsDigest} from '../../scripts/evidence.mjs';
const core=fileURLToPath(new URL('../../scripts/',import.meta.url));
const architecture=fileURLToPath(new URL('../../../overdrive-review/scripts/build-architecture.mjs',import.meta.url));
export async function qualityFixture(t,{endpointKind='worktree',view='worktree'}={}){
 const f=await requirementsFixture(t);const root=f.root;
 const write=(path,value)=>{mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),typeof value==='string'?value:JSON.stringify(value));};
 const raw=(script,...args)=>execFileSync(process.execPath,[script,...args],{cwd:root,encoding:'utf8',stdio:'pipe'});
 const run=(...args)=>JSON.parse(raw(join(core,'workflow.mjs'),...args));const refresh=()=>raw(join(core,'workspace-review.mjs'));
 execFileSync('git',['init','-q','--template='],{cwd:root});write('.overdrive/.gitignore','/review/\n/scratch/\n');write('docs/report.md','# Report\n');write('scope.json',['docs']);write('plan.md','# Local report plan\n');
 if(endpointKind!=='worktree'){execFileSync('git',['add','docs/report.md'],{cwd:root});execFileSync('git',['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Fixture baseline'],{cwd:root});}
 const endpoint=['push','pull-request','merge'].includes(endpointKind)?'https://example.invalid/fixture/repo#refs/heads/fixture':endpointKind;
 const rule={title:'Review report',applies:'Delivery',pass:'All checks pass',evidence:'Observed report review',decider:'Owner',onFail:'Fix report'};
 const model={schemaVersion:1,title:'Reports',summary:'Document local report',version:'R1',state:'proposed',git:{endpoint,state:'agreed'},scope:{in:['Local report'],out:[]},requirements:f.binding,requirementScope:{included:['CASE-111111111111'],excluded:[],direction:['DIR-111111111111']},tasks:[{id:'T1',title:'Report',summary:'Local report guide',owner:'Owner',priority:'normal',status:'ready',dependencies:[],acceptance:['Local report guide'],requirementLinks:[{requirement:'REQ-111111111111',criteria:['CASE-111111111111'],direction:['DIR-111111111111']}]}],decisions:[],gates:{approve:[rule],quality:[{...rule,id:'review',tasks:['T1'],enforceAt:'quality-gate'}]}};
 write('roadmap.json',model);const saved=await updateReviewRecords(root,['roadmap','reports','delivery','roadmap.json']);
 write('decision.json',{by:'Owner',reference:'Fixture exact roadmap accepted',sha256:saved.source.sha256,artifactSha256:saved.artifact.sha256});const acceptance=run('roadmap-accept',saved.artifact.path,'decision.json').acceptance;
 const workflow='.overdrive/evidence/workflow/T1.json';
 const record={schemaVersion:6,task:'T1',roadmap:JSON.parse(readFileSync(join(root,acceptance.path))),inventory:run('capture','scope.json'),plan:{id:'P1',source:run('proof','plan.md'),requirements:f.binding,scope:['docs'],endpoint,endpointKind},quality:{checks:['review'],verifiers:{review:{reviewer:'Owner'}},testPaths:[],productionPaths:[],nonCodePaths:['docs'],decisionBy:'Owner'}};
 record.plan.approval={by:'Owner',reference:'Fixture scope and terms approved',sha256:record.plan.source.sha256,roadmapSha256:record.roadmap.source.sha256,termsSha256:reviewedTermsDigest(root,record)};
 const checkpoint=values=>write('.overdrive/tasks/T1.json',{schemaVersion:4,stage:'implementation',status:'in-progress',workflow,requirements:f.binding,spinHolds:[],...values});
 write(workflow,record);checkpoint({});refresh();
 const map={task:'T1',plan:'P1',workflow,title:'Report',summary:'Local guide',nodes:[{id:'reports',kind:'component',title:'Reports',summary:'Local reports'},{id:'guide',kind:'file',component:'reports',path:'docs/report.md',title:'Report guide',summary:'Explain local report'}],edges:[],entryPoints:['reports'],coverage:['Local report guide']};
 write('map.json',map);const output=raw(architecture,'--implementation','map.json');const blueprint=/ at .*?(\.overdrive\/evidence\/architecture-review\/[^\n]+\/index\.html)/.exec(output)[1];record.architecture={implementation:run('proof',blueprint)};write(workflow,record);refresh();
 write('docs/report.md','# Report\nRun locally and inspect the CSV output.\n');const {digest:candidate}=run('candidate',workflow);
 const checkPath='.overdrive/evidence/workflow/T1-review.json';assert.match(readFileSync(join(root,'docs/report.md'),'utf8'),/Run locally/);
 write(checkPath,{id:'review',candidate,outcome:'passed',reference:checkPath,reviewer:'Owner',result:'Fixture review observed the local run instruction in the report'});
 const checks='.overdrive/evidence/workflow/T1-checks.json';write(checks,[{id:'review',candidate,outcome:'passed',reference:checkPath,source:run('proof',checkPath)}]);
 const candidateMap='.overdrive/evidence/architecture-review/T1/candidate/index.html';write('map.json',{...map,changes:[{path:'docs/report.md',status:'modified'}]});raw(architecture,'map.json',candidateMap);record.architecture.candidate=run('proof',candidateMap);write(workflow,record);
 const bound={task:'T1',workflow,candidate,planSha256:record.plan.source.sha256,termsSha256:record.plan.approval.termsSha256};
 const findingsPath='.overdrive/evidence/workflow/T1-findings.json';write(findingsPath,{...bound,findings:[]});const findings=run('proof',findingsPath);
 const qualityPath='.overdrive/evidence/workflow/T1-decision.json';write(qualityPath,{...bound,outcome:'approved',by:'Owner',reference:'Fixture owner approved this exact candidate'});const qualityDecision=run('proof',qualityPath);
 let revision;if(view!=='worktree')execFileSync('git',['add','docs/report.md'],{cwd:root});if(view==='commit'){execFileSync('git',['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Fixture candidate'],{cwd:root});revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();}
 const current={...(revision?{commit:revision}:{}),stage:'quality',candidate,checks,findings,qualityDecision};checkpoint(current);refresh();assert.equal(run('quality',workflow,checks,view,...(revision?[revision]:[])).ready,true);
 return {...f,write,raw,run,refresh,workflow,record,model,checks,checkPath,candidate,current,checkpoint,acceptance,view,revision};
}
