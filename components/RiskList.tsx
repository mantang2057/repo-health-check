'use client';

import { useState } from 'react';
import type { RiskItem, Severity } from '@/lib/types';

const GROUP_META: Record<Severity, { label: string; dot: string; badge: string; card: string }> = {
  high: { label: '高危', dot: 'bg-rose-500', badge: 'bg-rose-100 text-rose-700', card: 'border-rose-200' },
  medium: { label: '中危', dot: 'bg-amber-500', badge: 'bg-amber-100 text-amber-700', card: 'border-amber-200' },
  low: { label: '低危', dot: 'bg-sky-500', badge: 'bg-sky-100 text-sky-700', card: 'border-sky-200' },
};

export function RiskList({ risks }: { risks: RiskItem[] }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const severities: Severity[] = ['high', 'medium', 'low'];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-slate-900">主要风险清单</h3>
        <span className="text-sm text-slate-500">共 {risks.length} 类</span>
      </div>

      {risks.length === 0 ? (
        <p className="mt-6 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-700">
          未发现风险项，当前仓库接入条件良好。
        </p>
      ) : (
        <div className="mt-5 space-y-5">
          {severities.map((severity) => {
            const group = risks.filter((risk) => risk.severity === severity);
            if (group.length === 0) return null;
            return (
              <div key={severity}>
                <div className="mb-2 flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${GROUP_META[severity].dot}`} />
                  <span className="text-sm font-medium text-slate-700">
                    {GROUP_META[severity].label}（{group.length}）
                  </span>
                </div>
                <div className="space-y-2">
                  {group.map((risk) => {
                    const key = `${risk.ruleId}::${risk.files[0] ?? ''}`;
                    const open = openKey === key;
                    return (
                      <div key={key} className={`overflow-hidden rounded-lg border ${GROUP_META[severity].card} bg-white`}>
                        <button
                          type="button"
                          onClick={() => setOpenKey(open ? null : key)}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-slate-800">{risk.title}</span>
                            <span className="mt-0.5 block truncate text-xs text-slate-500">
                              {risk.ruleId} · {risk.count} 处 · {risk.files.length} 个文件
                            </span>
                          </span>
                          <span className="shrink-0 text-xs text-slate-400">{open ? '收起' : '证据'}</span>
                        </button>
                        {open && (
                          <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3">
                            {risk.evidence.length === 0 ? (
                              <p className="text-xs text-slate-500">该项为文件/配置级检查，无逐行证据。</p>
                            ) : (
                              <ul className="space-y-1.5 font-mono text-xs text-slate-600">
                                {risk.evidence.map((item, index) => (
                                  <li key={index} className="break-all">
                                    <span className="text-slate-400">{item.file}:{item.line || '—'}</span> {item.evidence}
                                  </li>
                                ))}
                              </ul>
                            )}
                            {risk.files.length > 1 && (
                              <p className="mt-2 text-xs text-slate-500">
                                其他文件：{risk.files.slice(1, 6).join('、')}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
