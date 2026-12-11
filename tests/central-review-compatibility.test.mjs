import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {existsSync,mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
const source=fileURLToPath(new URL('../',import.meta.url));
const root=mkdtempSync(join(tmpdir(),'central-review-compat-'));
after(()=>rmSync(root,{recursive:true,force:true}));
test('installed fifteen-skill bundle includes the canonical Spin review renderer',async()=>{
 const dest=join(root,'skills');execFileSync('python3',['-B',join(source,'install.py'),'--local','--dest',dest]);
 assert.equal(readdirSync(dest).length,15);
 assert.ok(existsSync(join(dest,'spin-review/SKILL.md')));
 const modern=await import(pathToFileURL(join(dest,'spin-review/scripts/workspace-review.mjs')));
 const legacy=await import(pathToFileURL(join(dest,'overdrive/scripts/workspace-review.mjs')));
 assert.equal(legacy.refreshWorkspaceReview,modern.refreshWorkspaceReview);
 const canonical=await import(pathToFileURL(join(dest,'spin-review/scripts/review-page.mjs')));
 const oldPage=await import(pathToFileURL(join(dest,'overdrive/scripts/review-page.mjs')));
 assert.equal(oldPage.loadReviewPage,canonical.loadReviewPage);
 assert.ok((await canonical.loadReviewPage())({roadmap:[],plan:[],design:[],architecture:[],infrastructure:[],warnings:[]}));
});
test('Spin central review routes preserve domain review procedure descriptors',async()=>{
 const {resolveOperation}=await import('../skills/spin/scripts/operations.mjs');
 const route=resolveOperation('spin',['review','refresh']);assert.equal(route.kind,'execute');
 assert.ok(route.script.includes('spin-review/'));
 assert.equal(resolveOperation('spin',['review']).skill,'spin-review');
 assert.throws(()=>resolveOperation('spin',['review','not-a-mode']));
});
