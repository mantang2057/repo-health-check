import type { DimensionScore } from '@/lib/types';

export function DimensionBars({ dimensions }: { dimensions: DimensionScore[] }) {
  return (
    <div className="mt-5 space-y-5">
      {dimensions.map((dimension) => {
        const percent = Math.round((dimension.score / dimension.max) * 100);
        const barColor = percent >= 80 ? 'bg-emerald-500' : percent >= 50 ? 'bg-amber-500' : 'bg-rose-500';
        return (
          <div key={dimension.key}>
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-medium text-slate-700">{dimension.label}</span>
              <span className="text-sm tabular-nums text-slate-500">
                {dimension.score} / {dimension.max}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full ${barColor} transition-all duration-700`}
                style={{ width: `${percent}%` }}
              />
            </div>
            {dimension.details.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-slate-500">
                {dimension.details.map((detail, index) => (
                  <li key={index}>· {detail}</li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
