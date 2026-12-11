import {sameWorkspaceValue as same} from './workspace-paths.mjs';

import {text} from './milestone-model.mjs';

// Command, human and hosted results have different authority. An exit status is
// meaningful only for an actual command; never invent one for a human decision.
export function verifyMilestoneResult(data,verifier,candidate){
 if(data.outcome!=='passed')throw new Error('Actual passing verifier result required');
 text(data.result,'observed verifier result');
 if(verifier.command){if(data.command!==verifier.command||data.exitCode!==0||data.reviewer!==undefined||data.job!==undefined)throw new Error('Approved command and successful exit required');}
 else if(verifier.reviewer){if((data.reviewer??data.by)!==verifier.reviewer||data.command!==undefined||data.exitCode!==undefined||data.job!==undefined)throw new Error('Actual named reviewer result required');text(data.reference,'human result reference');}
 else if(verifier.job){if(data.job!==verifier.job||!data.run?.startsWith('https://')||!same(data.testedCandidate,candidate)||data.command!==undefined||data.exitCode!==undefined)throw new Error('Exact hosted job/candidate result required');}
 else throw new Error('Unknown verifier authority');
 return data;
}
