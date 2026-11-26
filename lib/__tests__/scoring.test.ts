import { describe, expect, it } from 'vitest';
import { buildReport, buildRiskList, scoreFindings } from '../scoring';
import type { Category, ScanFinding, Severity } from '../types';

const finding = (
  ruleId: string,
  category: Category,
  severity: Severity = 'medium',
  file = 'a.js',
  line = 1,
): ScanFinding => ({ ruleId, category, severity, file, line, evidence: 'ev', message: `问题：${ruleId}` });

describe('评分模型', () => {
  it('无 finding 时满分且就绪度为高', () => {
    const result = scoreFindings([]);
    expect(result.score).toBe(100);
    expect(result.readiness).toBe('high');
    expect(result.dimensions.map((d) => d.score)).toEqual([25, 25, 20, 30]);
  });

  it('README 缺失扣 5 分', () => {
    expect(scoreFindings([finding('DOC_README_MISSING', 'docs')]).score).toBe(95);
  });

  it('README 缺两个章节扣 6 分', () => {
    const result = scoreFindings([
      finding('DOC_README_SECTION_MISSING', 'docs', 'low', 'README.md', 0),
      finding('DOC_README_SECTION_MISSING', 'docs', 'low', 'README.md', 0),
    ]);
    expect(result.score).toBe(94);
    expect(result.dimensions[0].score).toBe(19);
  });

  it('章节扣分不会变成负数', () => {
    const many = Array.from({ length: 10 }, () => finding('DOC_README_SECTION_MISSING', 'docs', 'low'));
    expect(scoreFindings(many).dimensions[0].score).toBe(13);
  });

  it('密钥泄露扣 15 分，.env 入库再扣 10 分', () => {
    expect(scoreFindings([finding('SECRET_SK', 'security', 'high')]).score).toBe(85);
    expect(scoreFindings([
      finding('SECRET_SK', 'security', 'high'),
      finding('SECURITY_ENV_COMMITTED', 'security', 'high'),
    ]).score).toBe(75);
  });

  it('Windows 脚本与硬编码路径各扣 10 分', () => {
    const result = scoreFindings([
      finding('CROSSPLATFORM_WINDOWS_SCRIPT', 'crossplatform'),
      finding('PATH_WINDOWS_DRIVE', 'crossplatform'),
    ]);
    expect(result.dimensions[2].score).toBe(0);
    expect(result.score).toBe(80);
  });

  it('全部规则命中时为 0 分且不建议接入', () => {
    const all: ScanFinding[] = [
      finding('DOC_README_MISSING', 'docs'),
      ...Array.from({ length: 4 }, () => finding('DOC_README_SECTION_MISSING', 'docs', 'low')),
      finding('DOC_DEPENDENCY_MISSING', 'docs'),
      finding('START_SCRIPT_MISSING', 'startup'),
      finding('START_LOCK_MISSING', 'startup', 'low'),
      finding('START_CONTAINER_CI_MISSING', 'startup', 'low'),
      finding('START_PKG_INVALID', 'startup'),
      finding('CROSSPLATFORM_WINDOWS_SCRIPT', 'crossplatform'),
      finding('PATH_WINDOWS_DRIVE', 'crossplatform'),
      finding('SECRET_SK', 'security', 'high'),
      finding('SECURITY_ENV_COMMITTED', 'security', 'high'),
      finding('SECURITY_GITIGNORE_MISSING', 'security'),
    ];
    const result = scoreFindings(all);
    expect(result.score).toBe(0);
    expect(result.readiness).toBe('blocked');
    expect(result.dimensions.every((d) => Number.isFinite(d.score) && d.score >= 0)).toBe(true);
  });
});

describe('风险清单', () => {
  it('按高危到低危排序', () => {
    const risks = buildRiskList([
      finding('LOW_RULE', 'docs', 'low'),
      finding('HIGH_RULE', 'security', 'high'),
      finding('MID_RULE', 'startup', 'medium'),
    ]);
    expect(risks.map((r) => r.severity)).toEqual(['high', 'medium', 'low']);
  });

  it('同 ruleId + file 合并并统计次数', () => {
    const risks = buildRiskList([
      finding('SECRET_SK', 'security', 'high', 'app.js', 3),
      finding('SECRET_SK', 'security', 'high', 'app.js', 9),
      finding('SECRET_SK', 'security', 'high', 'other.js', 2),
    ]);
    expect(risks).toHaveLength(2);
    expect(risks[0].count).toBe(2);
    expect(risks[0].evidence).toHaveLength(2);
  });
});

describe('报告组装', () => {
  it('包含 commit、评分、风险与摘要', () => {
    const report = buildReport({
      repoUrl: 'https://github.com/o/r',
      owner: 'o',
      repo: 'r',
      branch: 'HEAD',
      commitSha: 'a'.repeat(40),
      files: [{ path: 'a.js', size: 10, isText: true }],
      findings: [finding('SECRET_SK', 'security', 'high')],
    });
    expect(report.basedOnCommit).toBe('a'.repeat(40));
    expect(report.score).toBe(85);
    expect(report.risks).toHaveLength(1);
    expect(report.summary).toContain('85/100');
    expect(report.fileCount).toBe(1);
  });
});
