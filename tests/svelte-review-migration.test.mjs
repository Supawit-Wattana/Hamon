import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadReviewPage} from '../skills/spin-review/scripts/review-page.mjs';
import {embeddedSnapshot} from '../skills/overdrive/scripts/evidence.mjs';
const empty={roadmap:[],plan:[],design:[],architecture:[],infrastructure:[],warnings:[],checkpointInputs:{T1:'kept'}};
test('installed renderer produces a standalone Svelte page and preserves the canonical snapshot reader',async()=>{
 const render=await loadReviewPage();const html=render(empty);
 assert.match(html,/data-renderer="svelte"/,'the compiled Svelte application must own rendering');
 assert.deepEqual(embeddedSnapshot(html,'review-data'),empty);
 assert.equal(render.assets.size,0);
 assert.doesNotMatch(html,/<script[^>]+src=|<link[^>]+rel="stylesheet"/);
 assert.doesNotMatch(html,/window\.ELK|function createFloorplanMap|ensureReviewGraphAssets/);
 assert.ok(Buffer.byteLength(html)<600000,'empty single HTML must not embed the 1.6 MB browser layout engine');
});
test('snapshot injection cannot terminate the JSON script and retains literal user content',async()=>{
 const data={...empty,warnings:['literal </script><b>text</b> $& $` \u2028 \u2029']};
 const html=(await loadReviewPage())(data);assert.deepEqual(embeddedSnapshot(html,'review-data'),data);
 assert.equal((html.match(/id="review-data"/g)??[]).length,1);
 assert.doesNotMatch(html,/<b>text<\/b>/);
});
test('single HTML carries the bundled runtime copyright and permission notices',async()=>{
 const html=(await loadReviewPage())(empty);
 assert.equal(html.includes('Svelte Contributors'),true);
 assert.equal(html.includes('Luke Edwards'),true);
 assert.equal(html.includes('Benjamin McCann'),true);
 assert.equal(html.includes('Permission is hereby granted'),true);
});
