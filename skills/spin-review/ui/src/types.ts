export type {MilestonePlanView, ExecutionTaskView, CheckView, MilestoneDecisionView, MilestoneSummary} from './review-contracts';
// Compatibility payload for legacy and third-party map views. Milestone producers
// and the Tasks consumer use review-contracts directly, without this index signature.
export type LegacyArtifact=Record<string,any> & {id:string};
export type Artifact=LegacyArtifact;
export type ReviewData=Record<string,any>;
export type Action=Record<string,any> & {id:string,kind:string,expected:any};
export type GraphNode=Record<string,any> & {id:string,name?:string};
export type GraphEdge=Record<string,any> & {id:string,from:string,to:string};
export type Box={id:string,x:number,y:number,width:number,height:number};
export type Layout={key?:string,digest?:string,width:number,height:number,nodes:Box[],edges:(GraphEdge & {path:string})[]};
export type Presentation={schemaVersion?:number,digests?:Record<string,string>,layouts?:Record<string,Layout>,warnings?:string[],generatedAt?:string};
export type Route={mode:string,query:URLSearchParams};
export type Flow={nodes:string[],index:number,transitions:number[]};
