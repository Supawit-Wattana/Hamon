import {spawn} from 'node:child_process';
import {writeFileSync,realpathSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
export async function captureCommand({cwd,output,runId,command,timeoutMs=60000,env=process.env}){
 if(typeof runId!=='string'||!runId.trim()||!Array.isArray(command)||command.some(x=>typeof x!=='string')||!command[0]?.trim()||!Number.isSafeInteger(timeoutMs)||timeoutMs<1)throw new Error('Capture needs run identity, command and bounded timeout');
 const record={schemaVersion:1,kind:'hamon-evaluation-command',runId,command,cwd:realpathSync(cwd),startedAt:new Date().toISOString(),endedAt:null,exitCode:null,signal:null,timedOut:false,stdout:'',stderr:'',nativeDrain:'unverified'};
 await new Promise(resolveDone=>{
  const grouped=process.platform!=='win32';
  const child=spawn(command[0],command.slice(1),{cwd:record.cwd,env,detached:grouped,stdio:['ignore','pipe','pipe']});
  let deadline,escalation,terminal,done=false;
  function signalOwned(signal){
   if(!child.pid)return;
   try{if(grouped)process.kill(-child.pid,signal);else child.kill(signal);}
   catch(error){if(error.code!=='ESRCH')record.error=error.message;}
  }
  function finish(){
   if(done)return;done=true;clearTimeout(deadline);clearTimeout(escalation);clearTimeout(terminal);
   child.stdout?.destroy();child.stderr?.destroy();child.unref();
   record.endedAt=new Date().toISOString();resolveDone();
  }
  child.stdout?.setEncoding('utf8').on('data',chunk=>{record.stdout+=chunk;});
  child.stderr?.setEncoding('utf8').on('data',chunk=>{record.stderr+=chunk;});
  child.once('error',error=>{record.error=error.message;});
  child.once('exit',(code,signal)=>{record.exitCode=code;record.signal=signal;});
  child.once('close',(code,signal)=>{record.exitCode=code;record.signal=signal;finish();});
  deadline=setTimeout(()=>{
   record.timedOut=true;signalOwned('SIGTERM');
   escalation=setTimeout(()=>signalOwned('SIGKILL'),500);
   terminal=setTimeout(finish,1000);
  },timeoutMs);
 });
 writeFileSync(output,JSON.stringify(record,null,2)+'\n',{flag:'wx'});return record;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{const [output,runId,separator,...command]=process.argv.slice(2);if(separator!=='--')throw new Error('Use OUTPUT RUN_ID -- COMMAND ARG...');const result=await captureCommand({cwd:'.',output,runId,command});console.log(JSON.stringify({output,exitCode:result.exitCode,timedOut:result.timedOut}));process.exitCode=result.timedOut?124:result.exitCode??1;}catch(error){console.error(error.message);process.exitCode=1;}
}
