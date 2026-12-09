import { useState } from 'react';
import { clamp } from '../../engine/index.ts';
import type { AbDeltaPoint } from '../../lab/lab-controller.ts';
import { clientXToSvgX, useChartSize } from '../charts/useChartSize.ts';

type AbMetric = 'population' | 'speed' | 'size' | 'efficiency' | 'clades';

interface AbDeltaChartProps {
  series: readonly AbDeltaPoint[];
}

const METRICS: ReadonlyArray<{
  id: AbMetric;
  label: string;
  decimals: number;
  suffix: string;
  pickA: (p: AbDeltaPoint) => number;
  pickB: (p: AbDeltaPoint) => number;
}> = [
  { id: 'population', label: 'Population', decimals: 0, suffix: '', pickA: (p) => p.popA, pickB: (p) => p.popB },
  { id: 'speed', label: 'Speed', decimals: 1, suffix: '', pickA: (p) => p.speedA, pickB: (p) => p.speedB },
  { id: 'size', label: 'Size', decimals: 1, suffix: '', pickA: (p) => p.sizeA, pickB: (p) => p.sizeB },
  { id: 'efficiency', label: 'Efficiency', decimals: 0, suffix: '%', pickA: (p) => p.effA, pickB: (p) => p.effB },
  { id: 'clades', label: 'Clades', decimals: 0, suffix: '', pickA: (p) => p.cladesA, pickB: (p) => p.cladesB },
];

const PAD_L = 38;
const PAD_R = 14;
const PAD_T = 10;
const PAD_B = 18;

export function AbDeltaChart({ series }: AbDeltaChartProps) {
  const { ref: containerRef, width, height } = useChartSize(760, 128);
  const [metricId, setMetricId] = useState<AbMetric>('population');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const metric = METRICS.find((m) => m.id === metricId) ?? METRICS[0];

  const plotW = Math.max(40, width - PAD_L - PAD_R);
  const plotH = Math.max(40, height - PAD_T - PAD_B);

  const activePoint =
    hoverIdx !== null && hoverIdx >= 0 && hoverIdx < series.length
      ? series[hoverIdx]
      : series.length > 0
        ? series[series.length - 1]
        : null;
  const valA = activePoint ? metric.pickA(activePoint) : 0;
  const valB = activePoint ? metric.pickB(activePoint) : 0;
  const delta = valB - valA;
  const sign = delta > 0 ? '+' : '';

  const minTick = series.length > 0 ? series[0].tick : 0;
  const maxTick = series.length > 0 ? Math.max(minTick + 1, series[series.length - 1].tick) : 1;
  const tickSpan = maxTick - minTick;

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < series.length; i++) {
    const a = metric.pickA(series[i]);
    const b = metric.pickB(series[i]);
    if (a < minY) minY = a;
    if (b < minY) minY = b;
    if (a > maxY) maxY = a;
    if (b > maxY) maxY = b;
  }
  if (!Number.isFinite(minY)) {
    minY = 0;
    maxY = 10;
  }
  if (maxY - minY < 1) {
    minY = Math.max(0, minY - 1);
    maxY = maxY + 1;
  } else {
    const pad = (maxY - minY) * 0.12;
    minY = Math.max(0, minY - pad);
    maxY = maxY + pad;
  }
  const spanY = maxY - minY;

  const toX = (tick: number): number => PAD_L + ((tick - minTick) / tickSpan) * plotW;
  const toY = (val: number): number => PAD_T + plotH - ((val - minY) / spanY) * plotH;

  const buildLine = (pick: (p: AbDeltaPoint) => number): string =>
    series.map((p) => `${toX(p.tick).toFixed(1)},${toY(pick(p)).toFixed(1)}`).join(' ');

  const ptsA = buildLine(metric.pickA);
  const ptsB = buildLine(metric.pickB);
  const activeX = activePoint ? toX(activePoint.tick) : PAD_L;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (series.length < 2) return;
    const svgX = clamp(clientXToSvgX(e.currentTarget, e.clientX), PAD_L, PAD_L + plotW);
    const targetTick = minTick + ((svgX - PAD_L) / plotW) * tickSpan;

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < series.length; i++) {
      const d = Math.abs(series[i].tick - targetTick);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    setHoverIdx(bestIdx);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 text-xs">
        <div role="group" aria-label="Comparative A/B metric" className="flex items-center gap-1">
          {METRICS.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={m.id === metricId}
              onClick={() => setMetricId(m.id)}
              className={`evo-pressable rounded border px-2 py-0.5 text-[11px] font-medium ${
                m.id === metricId
                  ? 'border-[var(--accent-solid)]/55 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border-transparent text-[var(--text-secondary)] evo-surface-btn hover:text-[var(--text-primary)]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
          {hoverIdx !== null && activePoint && (
            <span className="evo-mono text-[var(--text-muted)]">t={activePoint.tick}</span>
          )}
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="h-0.5 w-3 border-t border-dashed border-[var(--trophic-herbivore)]" />
            Control{' '}
            <strong className="evo-mono font-medium text-[var(--trophic-herbivore)]">
              {valA.toFixed(metric.decimals)}
              {metric.suffix}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="h-0.5 w-3 bg-[var(--trophic-carnivore)]" />
            Exp{' '}
            <strong className="evo-mono font-medium text-[var(--trophic-carnivore)]">
              {valB.toFixed(metric.decimals)}
              {metric.suffix}
            </strong>
          </span>
          <span>
            Δ{' '}
            <strong className="evo-mono font-medium text-[var(--text-primary)]">
              {sign}
              {delta.toFixed(metric.decimals)}
              {metric.suffix}
            </strong>
          </span>
        </div>
      </div>

      <div
        ref={containerRef}
        className="flex-1 min-h-0 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/65 overflow-hidden"
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`Comparative ${metric.label} trajectory between Group A and Group B`}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverIdx(null)}
          className="h-full w-full block select-none cursor-crosshair"
        >
          <g className="pointer-events-none">
            {[0, 0.5, 1].map((frac) => {
              const y = PAD_T + plotH * (1 - frac);
              const val = minY + spanY * frac;
              return (
                <g key={frac}>
                  <line
                    x1={PAD_L}
                    y1={y}
                    x2={width - PAD_R}
                    y2={y}
                    stroke="rgba(148, 163, 184, 0.14)"
                    strokeWidth="1"
                  />
                  <text
                    x={PAD_L - 6}
                    y={y + 3}
                    textAnchor="end"
                    fill="var(--text-muted)"
                    className="evo-mono"
                    fontSize="9"
                  >
                    {val.toFixed(metric.decimals)}
                  </text>
                </g>
              );
            })}

            {series.length > 1 && (
              <>
                <polyline
                  points={ptsA}
                  fill="none"
                  stroke="var(--trophic-herbivore)"
                  strokeWidth="1.8"
                  strokeDasharray="5 3"
                />
                <polyline
                  points={ptsB}
                  fill="none"
                  stroke="var(--trophic-carnivore)"
                  strokeWidth="2"
                />
              </>
            )}

            {hoverIdx !== null && activePoint && (
              <g data-testid="ab-crosshair">
                <line
                  x1={activeX}
                  y1={PAD_T}
                  x2={activeX}
                  y2={PAD_T + plotH}
                  stroke="var(--accent-text)"
                  strokeWidth="1"
                  opacity="0.7"
                />
                <circle
                  cx={activeX}
                  cy={toY(metric.pickA(activePoint))}
                  r="3"
                  fill="var(--trophic-herbivore)"
                />
                <circle
                  cx={activeX}
                  cy={toY(metric.pickB(activePoint))}
                  r="3"
                  fill="var(--trophic-carnivore)"
                />
              </g>
            )}

            <text x={PAD_L} y={height - 4} fill="var(--text-muted)" className="evo-mono" fontSize="9">
              t={minTick}
            </text>
            <text
              x={width - PAD_R}
              y={height - 4}
              textAnchor="end"
              fill="var(--text-muted)"
              className="evo-mono"
              fontSize="9"
            >
              t={maxTick}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
