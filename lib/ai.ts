import { getConfig } from './config';
import { maskSecrets } from './logger';
import type { AiAdvice, Report } from './types';

interface AiPayload {
  oneLiner: string;
  suggestions: string[];
  migrationNotes: string;
}

function fallbackAdvice(report: Report): AiAdvice {
  const high = report.risks.filter((risk) => risk.severity === 'high');
  const cross = report.risks.filter((risk) => risk.category === 'crossplatform');
  const docs = report.risks.filter((risk) => risk.category === 'docs');
  const suggestions = [
    high.length > 0
      ? `先处理 ${high.length} 项高危风险，优先关闭真实密钥与 .env 入库问题。`
      : '未发现高危密钥风险，可先核对依赖版本与安全更新策略。',
    cross.length > 0
      ? `清理 ${cross.length} 类跨平台问题：把 Windows 脚本替换为跨平台命令，并移除用户目录硬编码。`
      : '跨平台表现良好，接入时仍建议确认 CI 运行环境与目标机器一致。',
    docs.length > 0
      ? `补齐文档：${docs[0].title}。接入前确认安装步骤可由新人独立复现。`
      : '文档较完整，建议再补充一页接入 checklist 便于团队复用。',
  ];
  return {
    oneLiner: `${report.owner}/${report.repo} 当前接入就绪度 ${report.score}/100，${high.length > 0 ? '存在高危风险，建议整改后接入' : '可进入接入评估阶段'}。`,
    suggestions,
    migrationNotes: '建议先在隔离环境克隆并按 README 走一遍启动流程，确认无平台相关路径依赖后再纳入正式接入清单。',
    degraded: true,
  };
}

function validatePayload(value: unknown): AiPayload {
  if (!value || typeof value !== 'object') throw new Error('模型返回不是对象');
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.oneLiner !== 'string' || !candidate.oneLiner.trim()) {
    throw new Error('模型返回缺少 oneLiner');
  }
  const suggestions = Array.isArray(candidate.suggestions)
    ? candidate.suggestions.filter((item): item is string => typeof item === 'string').slice(0, 3)
    : [];
  if (suggestions.length === 0) throw new Error('模型返回缺少 suggestions');
  return {
    oneLiner: candidate.oneLiner,
    suggestions,
    migrationNotes: typeof candidate.migrationNotes === 'string' ? candidate.migrationNotes : '',
  };
}

async function callModel(report: Report): Promise<AiPayload> {
  const config = getConfig();
  // 只发送脱敏后的结构化摘要，绝不发送原始 findings 证据或 .env 内容。
  const summary = {
    repo: `${report.owner}/${report.repo}`,
    score: report.score,
    readiness: report.readiness,
    fileCount: report.fileCount,
    dimensions: report.dimensions.map((d) => ({ label: d.label, score: d.score, max: d.max })),
    risks: report.risks.slice(0, 12).map((r) => ({ severity: r.severity, category: r.category, title: r.title, count: r.count })),
  };
  const response = await fetch(`${config.OPENAI_BASE_URL.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: config.OPENAI_MODEL,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: '你是代码仓库接入评估专家。只输出 JSON，字段为 oneLiner(string)、suggestions(string[3])、migrationNotes(string)。用简体中文，内容具体可执行，不要重复输入分数。',
        },
        { role: 'user', content: JSON.stringify(summary) },
      ],
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`AI 接口返回 HTTP ${response.status}`);
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('AI 接口返回为空');
  return validatePayload(JSON.parse(content));
}

async function withRetry<T>(task: () => Promise<T>, retries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/** AI 失败或缺少 key 时一律降级，不阻塞主报告。所有输出再做一次脱敏。 */
export async function generateAdvice(report: Report): Promise<AiAdvice> {
  const config = getConfig();
  if (!config.OPENAI_API_KEY.trim()) return fallbackAdvice(report);
  try {
    const payload = await withRetry(() => callModel(report));
    return {
      oneLiner: maskSecrets(payload.oneLiner),
      suggestions: payload.suggestions.map(maskSecrets).slice(0, 3),
      migrationNotes: maskSecrets(payload.migrationNotes),
      degraded: false,
    };
  } catch {
    return fallbackAdvice(report);
  }
}
