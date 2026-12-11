import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {saveRequirementsRevision,acceptRequirements} from '../../scripts/requirements-evidence.mjs';
export function requirementsModel(){return {schemaVersion:1,stream:'csv',revision:'R1-111111111111',title:'CSV export',owner:'Owner',problem:'Select report dates',users:['Customer'],outcome:'Export the intended rows',successMeasures:[],scope:{in:['Date range'],out:[]},requirements:[{id:'REQ-111111111111',behavior:'Include both UTC dates',acceptance:[{id:'CASE-111111111111',text:'Include the entire selected end day'}]}],direction:[{id:'DIR-111111111111',kind:'constraint',text:'Preserve omitted-date behavior',rationale:'Existing clients depend on it',priority:0}],assumptions:[],decisions:[],contextSources:[]};}
export async function requirementsFixture(t,{accepted=true}={}){
 const root=mkdtempSync(join(tmpdir(),'hamon-requirements-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 mkdirSync(join(root,'.overdrive'),{recursive:true});
 const {writeFileSync}=await import('node:fs');writeFileSync(join(root,'.overdrive/workspace.json'),JSON.stringify({schemaVersion:2}));
 const model=requirementsModel();const revision=await saveRequirementsRevision(root,model);
 const binding=accepted?await acceptRequirements(root,revision,{by:'Owner',reference:'Owner explicitly accepts this revision'}):undefined;
 return {root,model,revision,binding};
}
