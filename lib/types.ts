export type Severity = 'high' | 'medium' | 'low';
export type Category = 'docs' | 'startup' | 'crossplatform' | 'security';
export type Readiness = 'high' | 'medium' | 'low' | 'blocked';
export type DimensionKey = 'docs' | 'startup' | 'crossplatform' | 'security';

export interface ScanFinding {
  ruleId: string;
  category: Category;
  severity: Severity;
  file: string;
  line: number;
  evidence: string;
  message: string;
}

export interface RepoFile {
  path: string;
  size: number;
  isText: boolean;
}

export interface RepoSnapshot {
  root: string;
  files: RepoFile[];
  commitSha: string;
  owner: string;
  repo: string;
  branch: string;
}

export interface DimensionScore {
  key: DimensionKey;
  label: string;
  score: number;
  max: number;
  details: string[];
}

export interface RiskEvidence {
  file: string;
  line: number;
  evidence: string;
}

export interface RiskItem {
  ruleId: string;
  category: Category;
  severity: Severity;
  title: string;
  count: number;
  files: string[];
  evidence: RiskEvidence[];
}

export interface AiAdvice {
  oneLiner: string;
  suggestions: string[];
  migrationNotes: string;
  degraded: boolean;
}

export interface Report {
  repoUrl: string;
  owner: string;
  repo: string;
  branch: string;
  basedOnCommit: string;
  analyzedAt: string;
  score: number;
  readiness: Readiness;
  dimensions: DimensionScore[];
  risks: RiskItem[];
  findings: ScanFinding[];
  summary: string;
  fileCount: number;
  stale?: boolean;
  ai?: AiAdvice;
}
