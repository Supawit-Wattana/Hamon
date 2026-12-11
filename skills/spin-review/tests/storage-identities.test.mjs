import assert from 'node:assert/strict';
import {test} from 'node:test';
import {actionInspection,defaultExchange,requirementViews,sameDecisionTerms} from '../ui/src/workspace-model.ts';
import {canonicalStorageKey,sameStorageIdentity} from '../ui/src/storage-identity.ts';
import {architectureDecisionStatus,traceContext} from '../ui/src/delivery-model.ts';

const oldRevision='.overdrive/evidence/requirements/csv/R1/requirements.json';
const revision='.hamon/requirements/csv/R1/requirements.json';
const oldAcceptance=oldRevision.replace('requirements.json','acceptance.json');
const acceptance=revision.replace('requirements.json','acceptance.json');
const proof=(path,sha256='a'.repeat(64))=>({path,sha256});
const binding={revision:proof(oldRevision),acceptance:proof(oldAcceptance,'b'.repeat(64))};
const view={id:revision,accepted:true,status:'Accepted',revisionProof:proof(revision),binding:{revision:proof(revision),acceptance:proof(acceptance,'b'.repeat(64))}};

test('retained legacy requirements bind to canonical views while hashes stay exact',()=>{
 const snapshot={communication:{requirements:[view]}};
 assert.equal(requirementViews(snapshot,binding)[0],view);
 assert.equal(requirementViews(snapshot,{...binding,revision:proof(oldRevision,'c'.repeat(64))})[0].status,'Unverified');
});
test('pending exchanges recognize retained requirements references',()=>{
 const exchange={id:'EX1',status:'open',affectedTasks:['T1'],request:{origin:{task:'T1'},requirements:binding}};
 assert.equal(defaultExchange([exchange],view.binding,'T1'),exchange.id);
});
test('inspection links match aliased metadata without changing action request terms',()=>{
 const action={id:'exact-action-id',kind:'requirements.accept',target:binding.revision,expected:{target:binding.revision},context:{decisionKind:'requirements.accept'}};
 const before=JSON.stringify(action);
 assert.equal(actionInspection(action,{communication:{requirements:[view]}}).href,'#requirements?'+new URLSearchParams({requirements:oldRevision,sha256:binding.revision.sha256}));
 assert.equal(JSON.stringify(action),before);
 assert.equal(sameDecisionTerms(action,{...action,target:proof(revision),expected:{target:proof(revision)}}),false);
});
test('design references select their governing plan through storage aliases',()=>{
 const oldDesign='.overdrive/evidence/design-review/T1/D1.json',design='.hamon/evidence/design-review/T1/D1.json';
 const oldPlan='.overdrive/evidence/workflow/T1.json',plan='.hamon/evidence/workflow/T1.json';
 const artifact={id:design,task:'T1',governingRoadmap:'.hamon/delivery/roadmaps/main/R1/index.html',artifact:design+' · '+proof(design).sha256,status:'In review'};
 const data={currentTask:{plan:oldPlan},plan:[{id:plan,status:'Approved',designArtifact:proof(oldDesign)}]};
 assert.equal(traceContext(data,'design',artifact).plan,plan);
 assert.equal(architectureDecisionStatus(artifact,data.plan),'Plan approved');
 assert.equal(architectureDecisionStatus({...artifact,artifact:design+' · '+'c'.repeat(64)},data.plan),'In review');
});

test('storage identity keys honor mapped domains and exact path boundaries',()=>{
 assert.equal(canonicalStorageKey('.overdrive/evidence/roadmap-review/main/R1/index.html'),'.hamon/delivery/roadmaps/main/R1/index.html');
 assert.equal(canonicalStorageKey('.overdrive/tasks/T1.json'),'.hamon/delivery/tasks/T1.json');
 assert.equal(sameStorageIdentity('.overdrive/evidence/design-review/T1/D1.json','.hamon/evidence/design-review/T1/D1.json'),true);
 assert.equal(canonicalStorageKey('.overdrive-other/evidence/requirements/R1.json'),'.overdrive-other/evidence/requirements/R1.json');
 assert.equal(canonicalStorageKey('Literal .overdrive/tasks/T1.json'),'Literal .overdrive/tasks/T1.json');
 assert.equal(sameStorageIdentity('.overdrive/tasks/T1.json','.hamon/delivery/tasks/T2.json'),false);
});
