import {lstatSync,readFileSync} from 'node:fs';
import {join,parse,sep} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
export const workspaceMappings=JSON.parse(readFileSync(new URL('./workspace-paths.json',import.meta.url),'utf8'));
const prefix=(value,start)=>value===start||value.startsWith(start+'/');
function translate(path,pairs){if(typeof path!=='string')return path;for(const [from,to]of [...pairs].sort((a,b)=>b[0].length-a[0].length))if(prefix(path,from))return to+path.slice(from.length);return path;}
export function canonicalWorkspacePath(path){return translate(typeof path==='string'&&prefix(path,'.hamon')?'.overdrive'+path.slice(6):path,workspaceMappings);}
export function legacyWorkspacePath(path){return translate(canonicalWorkspacePath(path),workspaceMappings.map(([a,b])=>[b,a]));}
function info(path){try{return lstatSync(path);}catch(e){if(e.code==='ENOENT')return null;throw e;}}
export function selectedStorage(root,{allowMigration=false}={}){
 if(!allowMigration&&info(join(root,'.hamon-migration.json')))throw new Error('Workspace migration is in progress; run migrate to recover before reading or writing');
 const current=info(join(root,'.hamon')),legacy=info(join(root,'.overdrive'));
 if(current&&!current.isDirectory()||legacy&&!legacy.isDirectory())throw new Error('Expected direct workspace roots without symlinks');
 if(current&&legacy)throw new Error('Both .hamon and .overdrive exist; reconcile the workspace conflict');
 return current?'.hamon':legacy?'.overdrive':'.hamon';
}
export function storageRelative(root,path){
 if(typeof path!=='string'||!prefix(path,'.hamon')&&!prefix(path,'.overdrive'))return path;
 if(/[\\\0\r\n]/.test(path)||path.split('/').some(p=>!p||p==='.'||p==='..'))throw new Error('Invalid workspace storage path');
 return selectedStorage(root)==='.hamon'?canonicalWorkspacePath(path):legacyWorkspacePath(path);
}
export function storageAbsolute(root,path){return join(root,storageRelative(root,path));}
export function resolveStorageAbsolute(path){
 if(typeof path!=='string')return path;
 const parts=path.split(sep),at=parts.findIndex(part=>part==='.overdrive'||part==='.hamon');
 if(at<0)return path;const root=parts.slice(0,at).join(sep)||parse(path).root;
 return storageAbsolute(root,parts.slice(at).join('/'));
}
export const workspaceJoin=(...parts)=>resolveStorageAbsolute(join(...parts));
export function assertStorageWritable(root){selectedStorage(root);}
export function workspaceLockFolder(root,{legacyRoot=false}={}){return selectedStorage(root)==='.hamon'?'.hamon/runtime/locks':legacyRoot?'.overdrive':'.overdrive/scratch';}
const pathFields=new Set(['path','source','artifact','workflow','checks','handoff','record','roadmap','id']);
function comparison(value,key){
 if(key==='expected'||key==='actual')return value;
 if(typeof value==='string')return pathFields.has(key)?canonicalWorkspacePath(value):value;
 if(Array.isArray(value))return value.map(v=>comparison(v,key));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,comparison(v,k)]));
 return value;
}
export function sameWorkspaceValue(a,b){if(typeof a==='string'&&typeof b==='string')return canonicalWorkspacePath(a)===canonicalWorkspacePath(b);return isDeepStrictEqual(comparison(a),comparison(b));}
export function sameStoragePath(a,b){return canonicalWorkspacePath(a)===canonicalWorkspacePath(b);}
export const workspaceProofKey=reference=>JSON.stringify(comparison(reference));
