import {canonicalWorkspacePath, sameWorkspaceValue as isDeepStrictEqual} from './workspace-paths.mjs';
import {readFileSync,readlinkSync,lstatSync} from 'node:fs';
import {join} from 'node:path';

import {capture,candidate,GIT_INVENTORY_FORMAT} from './evidence.mjs';
import {sha256,verifyProof,repoPath,directPath,readRepoFile} from './repo-evidence.mjs';
import {immutableBytes} from './requirements-evidence.mjs';
import {scopePaths,within,wholeProof} from './milestone-model.mjs';
const manifests='.hamon/evidence/milestone-candidates',blobs='.hamon/evidence/milestone-blobs';
const bytes=value=>Buffer.from(JSON.stringify(value,null,2)+'\n');
const hash=value=>sha256(JSON.stringify(value));
function tree(base,scope,files){return hash({base,scope,files});}
function validateFiles(files,scope){if(!Array.isArray(files))throw new Error('Candidate inventory missing');const seen=new Set();for(const f of files){repoPath(f.path);if(!within(f.path,scope)||canonicalWorkspacePath(f.path).startsWith('.hamon/')||canonicalWorkspacePath(f.path).startsWith('.git/')||seen.has(canonicalWorkspacePath(f.path))||!['100644','100755','120000'].includes(f.mode)||!/^[a-f0-9]{64}$/.test(f.sha256))throw new Error('Invalid candidate file');seen.add(canonicalWorkspacePath(f.path));}return files;}
function delta(inventory,files){const field=inventory.format?'blob':'sha256',before=new Map(inventory.files.map(f=>[canonicalWorkspacePath(f.path),f])),after=new Map(files.map(f=>[canonicalWorkspacePath(f.path),f]));const changes=[];for(const path of [...new Set([...before.keys(),...after.keys()])].sort()){const a=before.get(path),b=after.get(path);if(a?.[field]===b?.[field]&&a?.mode===b?.mode)continue;changes.push({path,status:!b?'deleted':a?'modified':'added',mode:b?.mode??null,sha256:b?.sha256??null,...(inventory.format?{blob:b?.blob??null}:{})});}return changes;}
function gitDigest(inventory,changes){return hash(inventory.format?{format:inventory.format,base:inventory.base,scope:inventory.scope,files:changes.map(({path,status,mode,blob})=>({path,status,mode,blob}))}:{base:inventory.base,scope:inventory.scope,files:changes});}
export async function captureLocalCandidate(root,{inventory,scope=inventory?.scope}={}){
 scope=scopePaths(scope);if(!scope.length||scope.some(p=>canonicalWorkspacePath(p)==='.hamon'||canonicalWorkspacePath(p).startsWith('.hamon/')||p==='.git'||p.startsWith('.git/')))throw new Error('Evidence/Git paths cannot be candidate scope');
 for(const p of scope){let current=root;for(const part of p.split('/')){current=join(current,part);try{if(lstatSync(current).isSymbolicLink())throw new Error('Expected direct candidate scope without symlinks');}catch(e){if(e.code!=='ENOENT')throw e;}}}
 inventory=structuredClone(inventory??capture(root,scope,undefined,GIT_INVENTORY_FORMAT));if(!isDeepStrictEqual(scopePaths(inventory.scope),scope))throw new Error('Candidate scope differs from approved inventory');validateFiles(inventory.files,scope);
 const current=capture(root,scope,undefined,inventory.format);validateFiles(current.files,scope);const live=candidate(root,inventory);
 for(const f of current.files){const raw=f.mode==='120000'?readlinkSync(directPath(root,f.path,true),{encoding:'buffer'}):readFileSync(directPath(root,f.path));if(sha256(raw)!==f.sha256)throw new Error('Candidate changed during capture');await immutableBytes(root,blobs+'/'+f.sha256,raw);}
 if(!isDeepStrictEqual(capture(root,scope,undefined,inventory.format),current))throw new Error('Candidate changed during capture');
 const manifest={schemaVersion:1,kind:'local-candidate',base:inventory.base,scope,inventory,files:current.files,delta:live.files,gitDigest:live.digest,treeDigest:tree(inventory.base,scope,current.files)};const data=bytes(manifest);return immutableBytes(root,manifests+'/'+sha256(data)+'.json',data);
}
export function readLocalCandidate(root,reference){wholeProof(reference);if(canonicalWorkspacePath(reference.path)!==manifests+'/'+reference.sha256+'.json')throw new Error('Unexpected local candidate path');const manifest=JSON.parse(verifyProof(root,reference));if(manifest.kind!=='local-candidate'||manifest.schemaVersion!==1)throw new Error('Unsupported local candidate');const scope=scopePaths(manifest.scope);if(!isDeepStrictEqual(scope,manifest.inventory?.scope))throw new Error('Candidate inventory scope mismatch');validateFiles(manifest.files,scope);validateFiles(manifest.inventory.files,scope);if(!isDeepStrictEqual(delta(manifest.inventory,manifest.files),manifest.delta)||gitDigest(manifest.inventory,manifest.delta)!==manifest.gitDigest||tree(manifest.base,scope,manifest.files)!==manifest.treeDigest||manifest.base!==manifest.inventory.base)throw new Error('Candidate digest mismatch');
 const saved=new Map();for(const f of manifest.files){const raw=readRepoFile(root,blobs+'/'+f.sha256);if(sha256(raw)!==f.sha256)throw new Error('Candidate blob digest mismatch');saved.set(canonicalWorkspacePath(f.path),raw);}
 return {manifest,files:manifest.files,base:manifest.base,digest:manifest.treeDigest,gitDigest:manifest.gitDigest,delta:manifest.delta,scope,read(path){repoPath(path);if(!saved.has(path))throw new Error('Path is absent from retained candidate: '+path);return Buffer.from(saved.get(path));}};
}
export function verifyLocalCandidate(root,reference,expected={}){const result=readLocalCandidate(root,reference);for(const [key,value]of Object.entries(expected))if(!isDeepStrictEqual(result[key],value))throw new Error('Unexpected candidate '+key);return result;}
