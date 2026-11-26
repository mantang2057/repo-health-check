import type { AiAdvice } from '@/lib/types';

export function AiAdvicePanel({ ai }: { ai?: AiAdvice }) {
  if (!ai) return null;
  return (
    <section className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold text-indigo-950">AI 接入建议</h3>
        {ai.degraded && (
          <span className="rounded-full bg-white px-2.5 py-1 text-xs text-indigo-600">
            规则模板 · 未配置 AI
          </span>
        )}
      </div>
      <p className="mt-3 text-sm leading-relaxed text-slate-700">{ai.oneLiner}</p>
      <ol className="mt-4 space-y-2">
        {ai.suggestions.map((suggestion, index) => (
          <li key={index} className="flex gap-3 text-sm leading-relaxed text-slate-700">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-medium text-indigo-700">
              {index + 1}
            </span>
            <span>{suggestion}</span>
          </li>
        ))}
      </ol>
      <div className="mt-4 rounded-lg bg-white/70 p-3 text-xs leading-relaxed text-slate-600">
        <span className="font-medium text-indigo-800">迁移注意：</span>
        {ai.migrationNotes}
      </div>
    </section>
  );
}
