import { TRAIT_BOUNDS, type TelemetrySample } from '../../engine/index.ts';

interface TraitHistogramsProps {
  latest: TelemetrySample | null;
  baseline: TelemetrySample | null;
}

const TRACKED_TRAITS = [
  { key: 'speed', label: 'Speed', decimals: 1, scale: 1, suffix: '' },
  { key: 'size', label: 'Size', decimals: 1, scale: 1, suffix: '' },
  { key: 'visionRange', label: 'Vision Range', decimals: 0, scale: 1, suffix: '' },
  { key: 'energyEfficiency', label: 'Efficiency', decimals: 0, scale: 100, suffix: '%' },
] as const;

export function TraitHistograms({ latest, baseline }: TraitHistogramsProps) {
  if (!latest) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
        No trait telemetry available yet.
      </div>
    );
  }

  return (
    <div className="grid h-full grid-cols-2 lg:grid-cols-4 gap-3">
      {TRACKED_TRAITS.map(({ key, label, decimals, scale, suffix }) => {
        const dist = latest.traits[key];
        const baseDist = baseline?.traits[key];
        const bounds = TRAIT_BOUNDS[key];
        const meanDisp = (dist.mean * scale).toFixed(decimals);
        const stdDisp = (dist.stdDev * scale).toFixed(decimals);
        const delta = baseDist ? (dist.mean - baseDist.mean) * scale : 0;
        const deltaSign = delta > 0.05 ? '+' : '';

        let maxBin = 1;
        for (const v of dist.bins) if (v > maxBin) maxBin = v;
        if (baseDist) {
          for (const v of baseDist.bins) if (v > maxBin) maxBin = v;
        }

        const binCount = dist.bins.length;
        const w = 180;
        const h = 92;
        const padX = 6;
        const padY = 8;
        const plotW = w - padX * 2;
        const plotH = h - padY * 2;
        const barW = plotW / Math.max(1, binCount);

        const baseLinePts = baseDist
          ? baseDist.bins
              .map((count, idx) => {
                const cx = padX + (idx + 0.5) * barW;
                const cy = padY + plotH - (count / maxBin) * plotH;
                return `${cx.toFixed(1)},${cy.toFixed(1)}`;
              })
              .join(' ')
          : '';

        return (
          <div
            key={key}
            className="flex flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/65 p-2.5"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-primary)]">{label}</span>
              {baseDist && (
                <span
                  className={`evo-mono text-[10px] ${
                    Math.abs(delta) < 0.05
                      ? 'text-[var(--text-muted)]'
                      : delta > 0
                        ? 'text-[var(--trophic-herbivore)]'
                        : 'text-[var(--trophic-carnivore)]'
                  }`}
                >
                  {deltaSign}
                  {delta.toFixed(decimals)}
                  {suffix} vs t=0
                </span>
              )}
            </div>

            <div className="mt-0.5 evo-mono text-[11px] text-[var(--text-secondary)]">
              {meanDisp}
              {suffix} ± {stdDisp}
              {suffix}
            </div>

            <svg
              viewBox={`0 0 ${w} ${h}`}
              role="img"
              aria-label={`${label} population distribution`}
              className="mt-1.5 w-full flex-1 min-h-0 select-none"
            >
              {dist.bins.map((count, idx) => {
                const bh = (count / maxBin) * plotH;
                const x = padX + idx * barW + 1;
                const y = padY + plotH - bh;
                return (
                  <rect
                    key={idx}
                    x={x}
                    y={y}
                    width={Math.max(2, barW - 2)}
                    height={bh}
                    rx="1.5"
                    fill="var(--accent-solid)"
                    opacity="0.72"
                  />
                );
              })}

              {baseLinePts && (
                <polyline
                  points={baseLinePts}
                  fill="none"
                  stroke="var(--text-muted)"
                  strokeWidth="1.2"
                  strokeDasharray="3 2"
                  opacity="0.85"
                />
              )}
            </svg>

            <div className="flex items-center justify-between evo-mono text-[9.5px] text-[var(--text-muted)]">
              <span>
                {(bounds.min * scale).toFixed(decimals)}
                {suffix}
              </span>
              <span>
                {(bounds.max * scale).toFixed(decimals)}
                {suffix}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
