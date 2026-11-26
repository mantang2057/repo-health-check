import type {
  DimensionKey, DimensionScore, Readiness, Report, RepoFile, RiskItem, ScanFinding, Severity,
} from './types';

export const DIMENSION_LABELS: Record<DimensionKey, string> = {
  docs: '文档完整度',
  startup: '可启动性',
  crossplatform: '跨平台兼容',
  security: '安全',
};

export const DIMENSION_MAX: Record<DimensionKey, number> = {
  docs: 25,
  startup: 25,
  crossplatform: 20,
  security: 30,
};

export const READINESS_LABELS: Record<Readiness, string> = {
  high: '高 · 可直接接入',
  medium: '中 · 少量改造后可接入',
  low: '低 · 需要较多改造',
  blocked: '不推荐 · 风险过高',
};

const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
const SEVERITY_LABELS: Record<Severity, string> = { high: '高危', medium: '中危', low: '低危' };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const hasRule = (findings: ScanFinding[], ruleId: string) => findings.some((f) => f.ruleId === ruleId);
const countRule = (findings: ScanFinding[], ruleId: string) => findings.filter((f) => f.ruleId === ruleId).length;

export interface ScoreResult {
  score: number;
  readiness: Readiness;
  dimensions: DimensionScore[];
}

export function scoreFindings(findings: ScanFinding[]): ScoreResult {
  const docsScore =
    (hasRule(findings, 'DOC_README_MISSING') ? 0 : 5) +
    clamp(12 - 3 * countRule(findings, 'DOC_README_SECTION_MISSING'), 0, 12) +
    (hasRule(findings, 'DOC_DEPENDENCY_MISSING') || hasRule(findings, 'DOC_DEPENDENCY_EMPTY') ? 0 : 8);

  const startupScore =
    (hasRule(findings, 'START_SCRIPT_MISSING') ? 0 : 10) +
    (hasRule(findings, 'START_LOCK_MISSING') ? 0 : 5) +
    (hasRule(findings, 'START_CONTAINER_CI_MISSING') ? 0 : 5) +
    (hasRule(findings, 'START_PKG_INVALID') ? 0 : 5);

  const hasWindowsScript = findings.some((f) => f.ruleId === 'CROSSPLATFORM_WINDOWS_SCRIPT');
  const hasHardcodedPath = findings.some((f) => f.ruleId.startsWith('PATH_'));
  const crossplatformScore = (hasWindowsScript ? 0 : 10) + (hasHardcodedPath ? 0 : 10);

  const hasSecret = findings.some((f) => f.ruleId.startsWith('SECRET_'));
  const hasEnvCommitted = hasRule(findings, 'SECURITY_ENV_COMMITTED');
  const hasGitignoreIssue =
    hasRule(findings, 'SECURITY_GITIGNORE_MISSING') || hasRule(findings, 'SECURITY_GITIGNORE_ENV_MISSING');
  const securityScore = (hasSecret ? 0 : 15) + (hasEnvCommitted ? 0 : 10) + (hasGitignoreIssue ? 0 : 5);

  const keys: DimensionKey[] = ['docs', 'startup', 'crossplatform', 'security'];
  const values = [docsScore, startupScore, crossplatformScore, securityScore];
  const dimensions: DimensionScore[] = keys.map((key, index) => ({
    key,
    label: DIMENSION_LABELS[key],
    score: clamp(values[index], 0, DIMENSION_MAX[key]),
    max: DIMENSION_MAX[key],
    details: Array.from(
      new Set(findings.filter((f) => f.category === key).map((f) => f.message)),
    ).slice(0, 6),
  }));

  const score = dimensions.reduce((total, dimension) => total + dimension.score, 0);
  const readiness: Readiness = score >= 80 ? 'high' : score >= 60 ? 'medium' : score >= 40 ? 'low' : 'blocked';
  return { score, readiness, dimensions };
}

/** 同 ruleId + file 合并为一条风险，保留前 5 条证据。 */
export function buildRiskList(findings: ScanFinding[]): RiskItem[] {
  const grouped = new Map<string, RiskItem>();
  for (const finding of findings) {
    const key = `${finding.ruleId}::${finding.file}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.count += 1;
      if (existing.evidence.length < 5) {
        existing.evidence.push({ file: finding.file, line: finding.line, evidence: finding.evidence });
      }
    } else {
      grouped.set(key, {
        ruleId: finding.ruleId,
        category: finding.category,
        severity: finding.severity,
        title: finding.message,
        count: 1,
        files: [finding.file],
        evidence: [{ file: finding.file, line: finding.line, evidence: finding.evidence }],
      });
    }
  }
  return Array.from(grouped.values()).sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.ruleId.localeCompare(b.ruleId),
  );
}

export function buildSummary(score: number, readiness: Readiness, risks: RiskItem[], fileCount: number): string {
  const high = risks.filter((r) => r.severity === 'high').length;
  const medium = risks.filter((r) => r.severity === 'medium').length;
  const low = risks.filter((r) => r.severity === 'low').length;
  return `共扫描 ${fileCount} 个文本文件，识别 ${risks.length} 类风险（${SEVERITY_LABELS.high} ${high} / ${SEVERITY_LABELS.medium} ${medium} / ${SEVERITY_LABELS.low} ${low}）。接入就绪度：${READINESS_LABELS[readiness]}（${score}/100）。`;
}

export function buildReport(input: {
  repoUrl: string;
  owner: string;
  repo: string;
  branch: string;
  commitSha: string;
  files: RepoFile[];
  findings: ScanFinding[];
}): Report {
  const { score, readiness, dimensions } = scoreFindings(input.findings);
  const risks = buildRiskList(input.findings);
  return {
    repoUrl: input.repoUrl,
    owner: input.owner,
    repo: input.repo,
    branch: input.branch,
    basedOnCommit: input.commitSha,
    analyzedAt: new Date().toISOString(),
    score,
    readiness,
    dimensions,
    risks,
    findings: input.findings,
    summary: buildSummary(score, readiness, risks, input.files.length),
    fileCount: input.files.length,
  };
}
