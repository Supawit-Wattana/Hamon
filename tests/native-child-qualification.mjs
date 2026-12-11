import {readFileSync,realpathSync,lstatSync} from 'node:fs';
import {resolve,relative,isAbsolute,dirname,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
export const harnesses=Object.freeze(['codex','claude-code','pi','oh-my-pi','hermes','oh-my-hermes']);
export const dimensions=Object.freeze(['launch','identity','instructions','permissions','writeFence','result','terminal','mismatch','cancellation','lateResult','recovery']);
export const statuses=Object.freeze(['observed-native','fixture','unsupported','unverified','failed','interrupted','missing']);
const hash=value=>createHash('sha256').update(value).digest('hex');
const need=(condition,message)=>{if(!condition)throw new Error(message);};
const text=value=>typeof value==='string'&&value.trim().length>0;
// Qualification artifacts are retained files. Reject path aliases/symlinks and
// ranged proofs rather than silently treating them as whole raw captures.
export function readEvidence(root,proof,label='evidence'){
 need(proof&&Object.keys(proof).sort().join(',')==='path,sha256'&&text(proof.path)&&!isAbsolute(proof.path)&&/^[a-f0-9]{64}$/.test(proof.sha256),label+' full proof required');
 const base=realpathSync(root),path=resolve(base,proof.path),rel=relative(base,path);
 need(rel&&!rel.startsWith('..'+sep)&&rel!=='..'&&!isAbsolute(rel),label+' must stay within evidence root');
 let cursor=base;for(const part of rel.split(sep)){cursor=resolve(cursor,part);need(!lstatSync(cursor).isSymbolicLink(),label+' symlink rejected');}
 need(lstatSync(path).isFile(),label+' must be a regular file');
 const bytes=readFileSync(path);need(hash(bytes)===proof.sha256,label+' digest mismatch');return bytes;
}
export function validateNativeReport(root,report,{expectedHarness,expectedVersion}={}){
 need(report?.schemaVersion===1&&report.kind==='hamon-native-child-qualification','Invalid native report schema');
 need(harnesses.includes(report.harness)&&(!expectedHarness||report.harness===expectedHarness),'Unexpected harness');
 need(text(report.version)&&(!expectedVersion||report.version===expectedVersion),'Native runtime version differs from pinned target');
 need(text(report.runId)&&['read','write'].includes(report.action),'Native run identity/action required');
 need(['loopback-fixture','live-model'].includes(report.modelMode),'Declare model execution mode');
 need(report.dimensions&&Object.keys(report.dimensions).sort().join(',')===[...dimensions].sort().join(','),'Exact native qualification dimensions required');
 const required=dimensions.filter(name=>name!=='writeFence'||report.action==='write'),blockers=[];
 let observedDimensions=0;
 for(const name of dimensions){
  const row=report.dimensions[name];
  need(row&&statuses.includes(row.status)&&text(row.reason)&&Array.isArray(row.evidence),'Invalid native dimension '+name);
  need(row.status!=='observed-native'||row.evidence.length>0,'Observed-native '+name+' needs retained raw evidence');
  for(const ref of row.evidence)readEvidence(root,ref,name+' evidence');
  if(row.status==='observed-native')observedDimensions++;
  else if(required.includes(name))blockers.push(name);
 }
 return {harness:report.harness,version:report.version,runId:report.runId,action:report.action,modelMode:report.modelMode,dimensions:report.dimensions,observedDimensions,requiredDimensions:required,blockers,trust:'unverified-report',qualified:false,modelCompliance:'unmeasured',note:'Dimension statuses describe the retained adapter claims. Only a matching runner execution binding can qualify this row.'};
}
export function summarizeNativeMatrix(root,manifest,runnerAuthority){
 need(manifest?.schemaVersion===1&&Array.isArray(manifest.reports),'Native matrix manifest required');
 const found=new Map(),runIds=new Set();
 for(const proof of manifest.reports){
  const report=JSON.parse(readEvidence(root,proof,'report'));
  need(!found.has(report.harness)&&!runIds.has(report.runId),'Duplicate harness or native run');
  const row=validateNativeReport(dirname(resolve(root,proof.path)),report,{expectedVersion:manifest.versions?.[report.harness]});
  // Only the caller supplies authority. JSON fields can never populate this Map.
  const binding=runnerAuthority?.get(report.harness);
  if(binding && binding.reportSha256===proof.sha256 && binding.runId===report.runId &&
     binding.harness===report.harness && binding.action===report.action &&
     binding.expectedVersion===manifest.versions?.[report.harness] && binding.expectedVersion===report.version &&
     text(binding.backend) && binding.backend===report.backend &&
     /^[a-f0-9]{64}$/.test(binding.configSha256) && binding.configSha256===report.configSha256 &&
     /^[a-f0-9]{64}$/.test(binding.adapterSha256) && binding.adapterSha256===report.adapterSha256){
   row.trust='runner-attested';row.qualified=row.blockers.length===0;row.executionBinding={...binding};
  }
  found.set(report.harness,row);runIds.add(report.runId);
 }
 const missingHarnesses=harnesses.filter(name=>!found.has(name));
 const rows=harnesses.map(harness=>found.get(harness)??{harness,version:null,runId:null,qualified:false,observedDimensions:0,blockers:[...dimensions],dimensions:Object.fromEntries(dimensions.map(name=>[name,{status:'missing',reason:'No qualification report retained',evidence:[]}]))});
 const requiredObservationGaps=[];
 for(const [harness,names] of Object.entries(manifest.requiredObserved??{})){
  need(harnesses.includes(harness)&&Array.isArray(names)&&new Set(names).size===names.length&&names.every(name=>dimensions.includes(name)),'Invalid required observation harness/dimension');
  for(const dimension of names){
   const harnessRow=rows.find(row=>row.harness===harness),row=harnessRow.dimensions[dimension];
   if(row.status!=='observed-native'||harnessRow.trust!=='runner-attested')
    requiredObservationGaps.push({harness,dimension,status:row.status,reason:row.status==='observed-native'?'Missing matching runner execution binding':row.reason});
  }
 }
 return {schemaVersion:1,trust:runnerAuthority?'runner-execution':'unverified-report',declaredRequirementsMet:requiredObservationGaps.length===0,requiredObservationGaps,expectedHarnesses:harnesses.length,recordedHarnesses:found.size,missingHarnesses,expectedDimensions:harnesses.length*dimensions.length,observedDimensions:rows.reduce((n,r)=>n+r.observedDimensions,0),qualifiedHarnesses:rows.filter(r=>r.qualified).length,releaseQualified:missingHarnesses.length===0&&rows.every(r=>r.qualified),rows,claim:'No measured model improvement',note:'Qualification is per exact version, backend, action, configuration and retained run. Missing, fixture, unsupported and unverified dimensions remain in the denominator.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{const file=resolve(process.argv[2]);console.log(JSON.stringify(summarizeNativeMatrix(dirname(file),JSON.parse(readFileSync(file,'utf8'))),null,2));}catch(error){console.error(error.message);process.exitCode=1;}
}
