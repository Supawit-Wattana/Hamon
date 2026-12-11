import {createPublicKey,verify} from 'node:crypto';
import {realpathSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {assertText,repoPath,sha256,verifyProof} from '../../overdrive/scripts/repo-evidence.mjs';
import {immutableJson} from '../../overdrive/scripts/requirements-evidence.mjs';
import {canonicalWorkspacePath} from '../../overdrive/scripts/workspace-paths.mjs';
import {requireWritableWorkspace} from '../../overdrive/scripts/workspace-layout.mjs';

const folder='.hamon/config/native-collectors/';
const collectorPath=id=>folder+id+'.json';

export function wholeProof(root,reference,label){
 if(!reference||reference.begin!==undefined||reference.end!==undefined)throw new Error('Expected full '+label+' proof');
 return verifyProof(root,reference);
}

function publicKey(pem){
 if(typeof pem!=='string'||!/^-----BEGIN PUBLIC KEY-----\r?\n/.test(pem))throw new Error('Collector requires an Ed25519 public key');
 const key=createPublicKey(pem);
 if(key.asymmetricKeyType!=='ed25519')throw new Error('Collector public key must be Ed25519');
 return key;
}

export function previewCollector(root,input){
 if(!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(input.id??''))throw new Error('Invalid collector id');
 if(!['native','fixture'].includes(input.purpose))throw new Error('Specify native or fixture collector purpose');
 if(input.worktree!==realpathSync(root))throw new Error('Collector worktree differs');
 for(const field of ['mode','harness','profile','provider','model'])assertText(input.route?.[field],'collector route '+field);
 for(const field of ['scope','worker','context','backend','version'])assertText(input.executor?.[field],'collector executor '+field);
 if(!Array.isArray(input.definitionPaths)||!input.definitionPaths.length)throw new Error('List selected worker definition paths');
 const paths=input.definitionPaths.map(repoPath).map(canonicalWorkspacePath).sort();
 if(new Set(paths).size!==paths.length)throw new Error('Duplicate collector definition paths');
 const record={schemaVersion:1,kind:'hamon-native-collector',id:input.id,purpose:input.purpose,
  publicKey:publicKey(input.publicKey).export({format:'pem',type:'spki'}),route:input.route,executor:input.executor,
  worktree:input.worktree,definitionPaths:paths};
 return {path:collectorPath(input.id),record,preview:sha256(JSON.stringify(record))};
}

export async function registerCollector(root,input,confirmed){
 await requireWritableWorkspace(root);
 const {path,record,preview}=previewCollector(root,input);
 if(confirmed!==preview)throw new Error('Exact collector registration preview confirmation required');
 return immutableJson(root,path,record);
}

// The coordinator explicitly trusts this collector for one executor. Only its
// public key lives in this worktree. The signature covers exact capture bytes,
// including the hashes of all referenced child hook and instruction evidence.
export function verifyCollectorCapture(root,observation){
 if(!observation.collector)throw new Error('Registered native collector proof required');
 const collector=JSON.parse(wholeProof(root,observation.collector,'collector'));
 const expected=previewCollector(root,collector);
 if(canonicalWorkspacePath(observation.collector.path)!==expected.path||!isDeepStrictEqual(collector,expected.record))
  throw new Error('Invalid native collector registration');
 if(collector.purpose!=='native')throw new Error('A fixture collector cannot qualify native observations');
 const bytes=wholeProof(root,observation.capture,'native capture');
 if(typeof observation.signature!=='string'||!verify(null,bytes,publicKey(collector.publicKey),Buffer.from(observation.signature,'base64')))
  throw new Error('Invalid native capture signature');
 const capture=JSON.parse(bytes);
 if(capture.worktree!==collector.worktree||!isDeepStrictEqual(capture.route,collector.route)||!isDeepStrictEqual(capture.executor,collector.executor))
  throw new Error('Capture differs from registered collector executor/route/worktree');
 if(!Array.isArray(capture.definitions)||!isDeepStrictEqual(capture.definitions.map(d=>canonicalWorkspacePath(repoPath(d.path))).sort(),collector.definitionPaths))
  throw new Error('Capture differs from registered worker definition paths');
 return capture;
}
