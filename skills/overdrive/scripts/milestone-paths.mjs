import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {repoJson,repoPath} from './repo-evidence.mjs';
import {within} from './milestone-model.mjs';
const hook=fileURLToPath(new URL('../hooks/guardrail.py',import.meta.url));
export function milestonePathClasses(root,plan,paths,{historical=false}={}){
 paths=[...new Set(paths)];paths.forEach(repoPath);
 let policy;try{if(!historical)policy=repoJson(root,'.hamon/config/guardrail-policy.json');}catch(error){if(error.code!=='ENOENT')throw error;}
 let trusted={tests:[],production:[]};
 if(policy?.required){
  if(!policy.test_patterns?.length||!policy.production_patterns?.length)throw new Error('Invalid trusted guardrail path policy');
  trusted=JSON.parse(execFileSync('python3',[hook,'--classify'],{cwd:root,encoding:'utf8',input:JSON.stringify({paths,policy}),timeout:4000}));
  if(trusted.reason)throw new Error(trusted.reason);
 }
 const tests=[],production=[],nonCode=[];
 for(const path of paths){
  const test=within(path,plan.quality.testPaths??[]),prod=within(path,plan.quality.productionPaths??[]),other=within(path,plan.quality.nonCodePaths??[]);
  if(Number(test)+Number(prod)+Number(other)!==1)throw new Error('Missing or conflicting approved path classification: '+path);
  if(trusted.tests.includes(path)&&!test||trusted.production.includes(path)&&!prod)throw new Error('Plan conflicts with trusted workspace path classification: '+path);
  (test?tests:prod?production:nonCode).push(path);
 }
 return {tests,production,nonCode};
}
