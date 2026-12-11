import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';

// Check canonical milestone producers and the actual Tasks script. Legacy map
// payloads remain a separate compatibility surface, not an escape hatch here.
const root=dirname(fileURLToPath(import.meta.url)),require=createRequire(import.meta.url);
const compiler=join(dirname(require.resolve('typescript/package.json')),'bin/tsc');
const scratch=mkdtempSync(join(tmpdir(),'hamon-review-types-'));
function templateExpressions(template){
 let output='',loop=0;
 for(let at=0;at<template.length;at++){
  if(template[at]!=='{')continue;
  const start=++at;let depth=1,quote='';
  for(;at<template.length&&depth;at++){
   const ch=template[at];
   if(quote){if(ch==='\\')at++;else if(ch===quote)quote='';continue;}
   if(['"',"'",'`'].includes(ch)){quote=ch;continue;}
   if(ch==='{')depth++;else if(ch==='}')depth--;
  }
  if(depth)throw new Error('Unbalanced Tasks template expression');
  const expression=template.slice(start,at-1).trim();at--;
  if(expression.startsWith('#if '))output+='if('+expression.slice(4)+'){\n';
  else if(expression===':else')output+='}else{\n';
  else if(expression.startsWith(':else if '))output+='}else if('+expression.slice(9)+'){\n';
  else if(expression==='/if'||expression==='/each')output+='}\n';
  else if(expression.startsWith('@const '))output+='const '+expression.slice(7)+';\n';
  else if(expression.startsWith('#each ')){
   const each=expression.slice(6).match(/^(.+) as ([\w$]+)(?:,\s*([\w$]+))?(?: \((.+)\))?$/);
   if(!each)throw new Error('Unsupported Tasks each expression');
   output+='for(const ['+(each[3]??'__index'+loop++)+','+each[2]+'] of ('+each[1]+').entries()){\n';
   if(each[4])output+='void ('+each[4]+');\n';
  }else if(/^[#:@/]/.test(expression))throw new Error('Unsupported Tasks directive: '+expression);
  else output+='void ('+expression+');\n';
 }
 return output;
}
try {
 const component=readFileSync(join(root,'src/MilestoneTasks.svelte'),'utf8');
 const script=component.match(/<script lang="ts">([\s\S]*?)<\/script>/)?.[1];
 if(!script)throw new Error('Milestone Tasks script not found');
 const consumer=join(scratch,'MilestoneTasks.ts'),ambient=join(scratch,'host.d.ts');
 const template=component.replace(/<script[\s\S]*?<\/script>/,'').replace(/<style[\s\S]*?<\/style>/,'');
 writeFileSync(consumer,"declare function $props<T>(): T;\ndeclare function $derived<T>(value:T):T;\n"+script.replace("'./review-contracts'",JSON.stringify(join(root,'src/review-contracts')))+'\n'+templateExpressions(template));
 // Node runtime APIs are outside this view-contract check. Their values remain
 // untyped at the host boundary; explicit projection fields are checked below.
 writeFileSync(ambient,"declare module 'node:*';\ndeclare const Buffer:any;\ndeclare const process:any;\n");
 const result=spawnSync(process.execPath,[compiler,'--ignoreConfig','--noEmit','--allowJs','--checkJs','false','--strict','false','--skipLibCheck','--target','es2022','--module','esnext','--moduleResolution','bundler',ambient,consumer,join(root,'../scripts/milestone-review.mjs'),join(root,'../scripts/milestone-review-actions.mjs')],{cwd:root,stdio:'inherit'});
 if(result.error)throw result.error;
 process.exitCode=result.status??1;
}finally{rmSync(scratch,{recursive:true,force:true});}
