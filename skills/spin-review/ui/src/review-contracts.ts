export type Proof = {path: string; sha256: string};
export type RequirementBinding = {revision: Proof; acceptance?: Proof};
export type ExecutionRef = {milestoneId: string; taskId: string};
export type HoldView = {task?: ExecutionRef; reason: string; owner: string; next: string};
export type CheckView = {name: string; status: string; detail?: string};
export type ExecutionTaskView = {
 id: string; outcome: string; owner: string; scope: string[]; dependencies: string[];
 obligationIds: string[]; checkIds: string[]; estimateMinutes: number;
 verificationMode: 'tdd' | 'reuse' | 'non-code';
 status?: 'todo' | 'in-progress' | 'blocked' | 'done' | 'unverified';
 tddPhase?: 'not-started' | 'red' | 'green' | 'verified';
 active?: boolean; eligible?: boolean; superseded?: boolean; hold?: HoldView;
 epoch?: number; baseline?: Proof; red?: Proof; green?: Proof; result?: Proof;
};
export type RequirementLink = {requirement: string; criteria: string[]; direction: string[]; rationale?: string};
export type ObligationView = {id: string; outcome: string; scope: string[]; checkIds: string[]; requirementLinks: RequirementLink[]};
export type MilestonePlanView = {
 id: string; unitKind: 'milestone'; milestoneId: string; version: string; label: string; status: string;
 group?: string; kind?: string; issue?: string; fields?: Record<string, unknown>;
 approvalState?: string; approval?: string; governingRoadmap?: string; requirements?: RequirementBinding;
 source?: string; sourceProof?: Proof; artifact?: string; termsSha256?: string;
 body?: string; scope?: string[]; obligations?: ObligationView[];
 executionTasks?: ExecutionTaskView[]; executionVerified?: boolean;
 replacements?: {from: string; children: string[]}[]; taskHistory?: ExecutionTaskView[];
 taskSet?: Proof; activeTask?: {id: string; epoch: number}; milestoneStage?: string;
 candidate?: Proof; readiness?: string; readinessReason?: string; testCases?: CheckView[];
 designArtifact?: Proof; qualityStatus?: string; qualityReadiness?: string; verificationSummary?: string;
};
export type MilestoneSummary = {
 unitKind: 'milestone'; milestoneId: string; state?: Proof; plan?: string; roadmap?: string;
 stage?: string; status: string; owner?: string; next?: string; issue?: string;
 activeTask?: {id: string; epoch: number}; taskSet?: Proof; candidate?: Proof;
 progress?: {done: number; total: number};
 eligibility?: {ready: ExecutionRef[]; blocked: {task: ExecutionRef; reason: string; owner: string; next: string}[]; active?: ExecutionRef};
};
export type DecisionKind = 'plan.approve' | 'quality.approve' | 'design.approve' | 'review.requestChanges';
export type MilestoneDecisionView = {
 id: string; kind: DecisionKind; title: string; label: string; owner: string | null;
 domain: string; eligible: boolean; reason?: string | null; target: Proof;
 expected: {target: Proof; source?: Proof; candidate?: Proof; checkpoint?: Proof | null; termsSha256?: string; [key: string]: unknown};
 context: {unitKind: 'milestone'; milestoneId: string; decisionKind: Exclude<DecisionKind,'review.requestChanges'>; candidate?: string; historical?: boolean; [key: string]: unknown};
 detail?: Record<string, unknown>;
};
export type MilestoneActionInput = [
 kind: DecisionKind, domain: string, title: string, target: Proof, owner: string | null,
 expected: Omit<MilestoneDecisionView['expected'],'target'>, detail: Record<string, unknown>,
 reason: string | null, context: MilestoneDecisionView['context']
];
export type MilestoneReviewProjection = {
 plan: MilestonePlanView[]; milestones: MilestoneSummary[]; currentMilestone: MilestoneSummary | null;
 design: unknown[]; architecture: unknown[]; infrastructure: unknown[];
};
