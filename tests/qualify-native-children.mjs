import {mkdirSync,writeFileSync,readFileSync,realpathSync} from 'node:fs';
import {resolve,join,dirname,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {harnesses,dimensions,summarizeNativeMatrix} from './native-child-qualification.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
export async function runNativeQualifications({outputDir,sourceRoot,config={}}){
 const out=resolve(outputDir);mkdirSync(out,{recursive:false});
 const source=realpathSync(sourceRoot),manifest={schemaVersion:1,reports:[],versions:config.versions??{},requiredObserved:config.requiredObserved??{}};
 const authority=new Map();
 const backends={codex:'spawn_agent','claude-code':'Agent',pi:'example-subagent','oh-my-pi':'task',hermes:'delegate_task','oh-my-hermes':'hermes-child'};
 const configSha256=hash(JSON.stringify({source,config}));
 // Include the shared adapter implementations used by the three wrapper entry points.
 const adapterSha256=hash(JSON.stringify(harnesses.map(name=>[name,hash(readFileSync(new URL('./native-child/'+name+'.mjs',import.meta.url)))])));
 for(const harness of harnesses){
  const dir=join(out,harness);mkdirSync(dir);
  let report,binding;
  try{
   const adapter=await import(new URL('./native-child/'+harness+'.mjs',import.meta.url));
   report=await adapter.qualify({...config[harness],sourceRoot:source,outputDir:dir});
   if(report.harness!==harness)throw new Error('Adapter returned another harness');
   const backend=backends[harness];
   report={...report,backend,configSha256,adapterSha256};
   binding={harness,runId:report.runId,action:report.action,backend,configSha256,adapterSha256,expectedVersion:manifest.versions[harness]};
  }catch(error){
   const bytes=error.stack??String(error);writeFileSync(join(dir,'error.log'),bytes);
   report={schemaVersion:1,kind:'hamon-native-child-qualification',harness,version:'unavailable',runId:randomUUID(),action:'read',modelMode:'loopback-fixture',dimensions:Object.fromEntries(dimensions.map(name=>[name,{status:'failed',reason:'Adapter failed; inspect retained error.log',evidence:[{path:'error.log',sha256:hash(bytes)}]}]))};
  }
  writeFileSync(join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');
  const path=join(dir,'report.json');const reportSha256=hash(JSON.stringify(report,null,2)+'\n');manifest.reports.push({path:relative(out,path),sha256:reportSha256});
  if(binding)authority.set(harness,{...binding,reportSha256});
 }
 writeFileSync(join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
 const summary=summarizeNativeMatrix(out,manifest,authority);
 writeFileSync(join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n');
 return summary;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{
  const args=process.argv.slice(2),flag=args.indexOf('--require-qualified'),requireQualified=flag!==-1;if(requireQualified)args.splice(flag,1);
  const [outputDir,configFile,...extra]=args;if(!outputDir||extra.length)throw new Error('Use OUTPUT_DIR [CONFIG.json] [--require-qualified] from a workbench repository copy');
  const config=configFile?JSON.parse(readFileSync(configFile,'utf8')):{};
  const summary=await runNativeQualifications({outputDir,sourceRoot:fileURLToPath(new URL('..',import.meta.url)),config});
  console.log(JSON.stringify({summary:join(resolve(outputDir),'summary.json'),expectedHarnesses:summary.expectedHarnesses,recordedHarnesses:summary.recordedHarnesses,observedDimensions:summary.observedDimensions,expectedDimensions:summary.expectedDimensions,qualifiedHarnesses:summary.qualifiedHarnesses,releaseQualified:summary.releaseQualified},null,2));
  const failed=summary.rows.some(row=>Object.values(row.dimensions).some(d=>d.status==='failed'));
  process.exitCode=failed?1:!summary.declaredRequirementsMet?3:requireQualified&&!summary.releaseQualified?2:0;
 }catch(error){console.error(error.stack??error.message);process.exitCode=1;}
}
