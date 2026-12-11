// Public compatibility entrypoint; Spin owns the shared viewer.
export * from '../../spin-review/scripts/workspace-review.mjs';
import {workspaceReviewCommand} from '../../spin-review/scripts/workspace-review.mjs';
import {existsSync,realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
if(process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
 workspaceReviewCommand(process.argv.slice(2)).then(console.log).catch(error=>{console.error(error.message);process.exitCode=1;});
}
