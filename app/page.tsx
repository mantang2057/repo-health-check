'use client';

import { useState, type FormEvent } from 'react';
import { AiAdvicePanel } from '@/components/AiAdvicePanel';
import { DimensionBars } from '@/components/DimensionBars';
import { RiskList } from '@/components/RiskList';
import { ScoreRing } from '@/components/ScoreRing';
import { READINESS_LABELS } from '@/lib/scoring';
import type { AiAdvice, Report } from '@/lib/types';

type ScanReport = Report & { ai?: AiAdvice };

const EXAMPLES = [
  { label: 'octocat / Hello-World', url: 'https://github.com/octocat/Hello-World' },
  { label: 'expressjs / express', url: 'https://github.com/expressjs/express' },
];

const STAGES = ['下载仓库', '解压文件', '规则扫描', '计算评分', '生成建议'];

function InfoRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className={`text-right text-slate-800 ${mono ? 'font-mono text-xs' : ''}`}>{value}</dd>
    </div>
  );
}

export default function Home() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState(0);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!url.trim()) {
      setError('请输入 GitHub 仓库链接');
      return;
    }
    setLoading(true);
    setError(null);
    setReport(null);
    setStage(0);
    const timer = window.setInterval(() => {
      setStage((current) => Math.min(current + 1, STAGES.length - 1));
    }, 900);
    try {
      const response = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const data = (await response.json()) as ScanReport & { error?: { message?: string } };
      if (!response.ok) {
        throw new Error(data.error?.message || `请求失败（HTTP ${response.status}）`);
      }
      setReport(data);
    } catch (caught) {
      setError(
        caught instanceof TypeError
          ? '网络连接失败，请检查网络后重试。'
          : caught instanceof Error
            ? caught.message
            : '体检失败，请稍后重试。',
      );
    } finally {
      window.clearInterval(timer);
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-5">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Git 仓库接入体检</h1>
            <p className="mt-1 text-sm text-slate-500">输入公开仓库链接，自动识别文档、跨平台与密钥风险</p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">
            GitHub · 公开仓库
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <form onSubmit={handleSubmit}>
            <label htmlFor="repo-url" className="block text-sm font-medium text-slate-700">
              仓库链接
            </label>
            <div className="mt-2 flex flex-col gap-3 sm:flex-row">
              <input
                id="repo-url"
                type="text"
                inputMode="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://github.com/owner/repo"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-800 outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-200"
              />
              <button
                type="submit"
                disabled={loading}
                className="rounded-lg bg-slate-900 px-6 py-2.5 text-sm font-medium text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
              >
                {loading ? '体检中…' : '开始体检'}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>示例：</span>
              {EXAMPLES.map((example) => (
                <button
                  key={example.url}
                  type="button"
                  onClick={() => setUrl(example.url)}
                  className="rounded-full border border-slate-200 px-3 py-1 text-slate-600 transition hover:border-slate-400 hover:bg-slate-50"
                >
                  {example.label}
                </button>
              ))}
            </div>
          </form>

          {loading && (
            <div className="mt-5">
              <div className="flex gap-1.5">
                {STAGES.map((name, index) => (
                  <div
                    key={name}
                    className={`h-1.5 flex-1 rounded-full transition-colors ${
                      index <= stage ? 'bg-slate-800' : 'bg-slate-200'
                    }`}
                  />
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">正在进行：{STAGES[stage]}…</p>
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              <p className="font-medium">体检失败</p>
              <p className="mt-1">{error}</p>
            </div>
          )}
        </section>

        {report && (
          <div className="space-y-6">
            <section className="grid gap-6 lg:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="text-center text-sm font-medium text-slate-500">接入就绪度</h2>
                <div className="mt-4">
                  <ScoreRing score={report.score} />
                </div>
                <p className="mt-4 text-center text-base font-semibold text-slate-900">
                  {READINESS_LABELS[report.readiness]}
                </p>
                <dl className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 text-sm">
                  <InfoRow label="仓库" value={`${report.owner}/${report.repo}`} />
                  <InfoRow label="分支" value={report.branch} />
                  <InfoRow label="基于 commit" value={report.basedOnCommit.slice(0, 7)} mono />
                  <InfoRow label="分析时间" value={new Date(report.analyzedAt).toLocaleString('zh-CN')} />
                  <InfoRow label="扫描文件" value={`${report.fileCount} 个`} />
                </dl>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
                <h2 className="text-lg font-semibold text-slate-900">维度评分</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-500">{report.summary}</p>
                <DimensionBars dimensions={report.dimensions} />
              </div>
            </section>

            <RiskList risks={report.risks} />
            <AiAdvicePanel ai={report.ai} />
          </div>
        )}

        <footer className="pb-8 text-center text-xs text-slate-400">
          仅分析公开 GitHub 仓库 · 临时文件处理结束后自动清理 · 密钥证据已脱敏
        </footer>
      </main>
    </div>
  );
}
