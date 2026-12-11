import {existsSync,realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {repoJson} from '../../overdrive/scripts/repo-evidence.mjs';
import {openExchange,respondExchange,resolveExchange,disposeExchange,readExchange,listExchanges} from '../../overdrive/scripts/spin-evidence.mjs';
export async function exchangeCommand(root,[command,...args]){
 if(command==='ask'&&args.length===1)return openExchange(root,repoJson(root,args[0]));
 if(command==='respond'&&args.length===2)return respondExchange(root,args[0],repoJson(root,args[1]));
 if(command==='dispose'&&args.length===2)return disposeExchange(root,args[0],repoJson(root,args[1]));
 if(command==='resolve'&&args.length===2)return resolveExchange(root,args[0],repoJson(root,args[1]));
 if(command==='status'&&args.length<=1)return args.length?readExchange(root,args[0]):listExchanges(root);
 throw new Error('Usage: exchange.mjs ask INPUT | respond ID INPUT | resolve ID INPUT | dispose ID INPUT | status [ID]');
}
if(process.argv[1]&&existsSync(process.argv[1])&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url))exchangeCommand(process.cwd(),process.argv.slice(2)).then(value=>console.log(JSON.stringify(value))).catch(error=>{console.error(error.message);process.exitCode=1;});
