import {build} from 'vite';
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('.',import.meta.url));
const notices=new Map(),owners=new Map();
async function owner(id){
 let directory=dirname(id.split('?')[0]);const start=directory;
 while(directory!==dirname(directory)){
  if(owners.has(directory))return owners.get(directory);
  try{const pkg=JSON.parse(await readFile(join(directory,'package.json'),'utf8'));if(pkg.name){const value={name:pkg.name,version:pkg.version,directory};owners.set(start,value);return value;}}catch(error){if(error.code!=='ENOENT'&&!(error instanceof SyntaxError))throw error;}
  directory=dirname(directory);
 }
 return null;
}
await build({root,configFile:join(root,'vite.config.ts'),plugins:[{
 name:'hamon-runtime-notices',
 async transform(_source,id){
  if(!id.includes('/node_modules/'))return null;const pkg=await owner(id);if(!pkg||notices.has(pkg.name))return null;
  const license=(await readdir(pkg.directory)).find(name=>/^licen[cs]e(?:\.(?:md|txt))?$/i.test(name));
  if(!license)throw new Error('Bundled runtime '+pkg.name+' needs its distribution notice.');
  notices.set(pkg.name,pkg.name+' '+pkg.version+'\n'+await readFile(join(pkg.directory,license),'utf8'));return null;
 },
 generateBundle(){if(!notices.has('svelte'))throw new Error('Svelte runtime notice was not collected.');this.emitFile({type:'asset',fileName:'runtime-notices.txt',source:[...notices].sort(([a],[b])=>a.localeCompare(b)).map(([,text])=>text).join('\n\n')});},
}]});
const text=await readFile(join(root,'dist/index.html'),'utf8');
const licenseText=(await readFile(join(root,'dist/runtime-notices.txt'),'utf8')).replaceAll('-->','-- >');
const template=text.replace('</head>',()=>`<!-- Bundled runtime notices\n${licenseText}\n--></head>`);
const destination=join(root,'../assets/review-app.html');
if(process.argv.includes('--check')){
 if(await readFile(destination,'utf8')!==template)throw new Error('Compiled review template differs from maintained source. Run npm run build in the workbench and update the source asset.');
 console.log('Compiled review template matches source.');
}else{await writeFile(destination,template);console.log('Updated ../assets/review-app.html · '+Buffer.byteLength(template)+' bytes · sha256 '+createHash('sha256').update(template).digest('hex'));}
