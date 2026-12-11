import {existsSync,realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {proof,repoJson} from '../../overdrive/scripts/repo-evidence.mjs';
import {saveRequirementsRevision,acceptRequirements,requirementsRevision,requirementsDelegationReceipt,verifyRequirementsBinding} from '../../overdrive/scripts/requirements-evidence.mjs';
export async function requirementsCommand(root,[command,...args]){
 if(command==='snapshot'&&args.length===1)return saveRequirementsRevision(root,repoJson(root,args[0]));
 if(command==='accept'&&args.length===2)return acceptRequirements(root,proof(root,args[0]),repoJson(root,args[1]));
 if(command==='inspect'&&args.length===1){
  const path=args[0];const reference=proof(root,path);
  if(path.endsWith('/acceptance.json')){const receipt=repoJson(root,path);const binding={revision:receipt.requirements,acceptance:reference};return {binding,requirements:verifyRequirementsBinding(root,binding),accepted:true};}
  const requirements=requirementsRevision(root,reference),domainReceipt=requirementsDelegationReceipt(root,reference);let acceptance;
  try{acceptance=proof(root,path.replace(/\/requirements\.json$/, '/acceptance.json'));}
  catch(error){if(error.code==='ENOENT')return {revision:reference,requirements,...(domainReceipt?{domainReceipt}:{}),accepted:false};throw error;}
  const binding={revision:reference,acceptance};
  return {revision:reference,binding,requirements:verifyRequirementsBinding(root,binding),...(domainReceipt?{domainReceipt}:{}),accepted:true};
 }
 throw new Error('Usage: requirements.mjs snapshot INPUT | accept REVISION DECISION | inspect PATH');
}
if(process.argv[1]&&existsSync(process.argv[1])&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url))requirementsCommand(process.cwd(),process.argv.slice(2)).then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.message);process.exitCode=1;});
