import { useState } from 'react';
import { clamp, type TelemetrySample } from '../../engine/index.ts';
import type { TelemetryEvent, TelemetryEventKind } from '../../sandbox/telemetry-export.ts';
import { clientXToSvgX, useChartSize } from '../charts/useChartSize.ts';

interface PopulationChartProps {
  samples: readonly TelemetrySample[];
  events: readonly TelemetryEvent[];
}

const PAD_L = 38;
const PAD_R = 42;
const PAD_T = 18;
const PAD_B = 22;

function eventColor(kind: TelemetryEventKind): string {
  if (kind === 'famine') return 'var(--status-famine)';
  if (kind === 'heat-wave') return 'var(--status-heat)';
  if (kind === 'ice-age') return 'var(--status-cold)';
  if (kind === 'barrier-added' || kind === 'barrier-removed') return 'var(--accent-text)';
  return 'var(--text-muted)';
}

function buildPolyline(
  samples: readonly TelemetrySample[],
  minTick: number,
  tickSpan: number,
  maxY: number,
  plotW: number,
  plotH: number,
  pick: (s: TelemetrySample) => number,
): string {
  const pts: string[] = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const x = PAD_L + ((s.tick - minTick) / tickSpan) * plotW;
    const y = PAD_T + plotH - (pick(s) / maxY) * plotH;
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

export function PopulationChart({ samples, events }: PopulationChartProps) {
  const { ref: containerRef, width, height } = useChartSize(820, 176);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (samples.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
        Collecting initial telemetry sample…
      </div>
    );
  }

  const plotW = Math.max(40, width - PAD_L - PAD_R);
  const plotH = Math.max(40, height - PAD_T - PAD_B);

  const minTick = samples[0].tick;
  const maxTick = Math.max(minTick + 1, samples[samples.length - 1].tick);
  const tickSpan = maxTick - minTick;

  let popMax = 10;
  let foodMax = 20;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.herbivoreCount > popMax) popMax = s.herbivoreCount;
    if (s.carnivoreCount > popMax) popMax = s.carnivoreCount;
    if (s.foodCount > foodMax) foodMax = s.foodCount;
  }
  popMax = Math.ceil(popMax * 1.12);
  foodMax = Math.ceil(foodMax * 1.12);

  const herbPts = buildPolyline(samples, minTick, tickSpan, popMax, plotW, plotH, (s) => s.herbivoreCount);
  const carnPts = buildPolyline(samples, minTick, tickSpan, popMax, plotW, plotH, (s) => s.carnivoreCount);
  const foodPts = buildPolyline(samples, minTick, tickSpan, foodMax, plotW, plotH, (s) => s.foodCount);

  const firstX = PAD_L;
  const lastX = PAD_L + ((samples[samples.length - 1].tick - minTick) / tickSpan) * plotW;
  const baseY = PAD_T + plotH;
  const herbArea = `${firstX.toFixed(1)},${baseY} ${herbPts} ${lastX.toFixed(1)},${baseY}`;
  const carnArea = `${firstX.toFixed(1)},${baseY} ${carnPts} ${lastX.toFixed(1)},${baseY}`;

  const activeSample =
    hoverIdx !== null && hoverIdx >= 0 && hoverIdx < samples.length
      ? samples[hoverIdx]
      : samples[samples.length - 1];
  const activeX = PAD_L + ((activeSample.tick - minTick) / tickSpan) * plotW;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (samples.length < 2) return;
    const svgX = clamp(clientXToSvgX(e.currentTarget, e.clientX), PAD_L, PAD_L + plotW);
    const targetTick = minTick + ((svgX - PAD_L) / plotW) * tickSpan;

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const d = Math.abs(samples[i].tick - targetTick);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    setHoverIdx(bestIdx);
  };

  return (
    <div className="flex h-full flex-col">
      {/* Fixed-height legend + crosshair readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 text-xs">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--trophic-herbivore)]" />
            Herbivores
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span aria-hidden="true" className="h-2 w-2 rotate-45 bg-[var(--trophic-carnivore)]" />
            Carnivores
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span aria-hidden="true" className="h-0.5 w-3 border-t border-dashed border-[var(--trophic-food)]" />
            Food
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
          <span>
            Tick <strong className="evo-mono font-medium text-[var(--text-primary)]">{activeSample.tick}</strong>
          </span>
          <span>
            Herb <strong className="evo-mono font-medium text-[var(--trophic-herbivore)]">{activeSample.herbivoreCount}</strong>
          </span>
          <span>
            Carn <strong className="evo-mono font-medium text-[var(--trophic-carnivore)]">{activeSample.carnivoreCount}</strong>
          </span>
          <span>
            Food <strong className="evo-mono font-medium text-[var(--trophic-food)]">{activeSample.foodCount}</strong>
          </span>
          <span>
            Gen <strong className="evo-mono font-medium text-[var(--text-primary)]">{activeSample.meanGeneration.toFixed(1)}</strong>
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
          aria-label="Population dynamics over simulation ticks"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverIdx(null)}
          className="h-full w-full block select-none cursor-crosshair"
        >
          {/* Horizontal gridlines + Y labels */}
          <g className="pointer-events-none">
            {[0, 0.5, 1].map((frac) => {
              const y = PAD_T + plotH * (1 - frac);
              const popVal = Math.round(popMax * frac);
              const foodVal = Math.round(foodMax * frac);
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
                    fontSize="9.5"
                  >
                    {popVal}
                  </text>
                  <text
                    x={width - PAD_R + 6}
                    y={y + 3}
                    textAnchor="start"
                    fill="var(--trophic-food)"
                    opacity="0.7"
                    className="evo-mono"
                    fontSize="9.5"
                  >
                    {foodVal}
                  </text>
                </g>
              );
            })}

            {/* Event markers */}
            {events.map((ev, idx) => {
              if (ev.tick < minTick || ev.tick > maxTick) return null;
              const x = PAD_L + ((ev.tick - minTick) / tickSpan) * plotW;
              const col = eventColor(ev.kind);
              return (
                <g key={`${ev.tick}-${ev.kind}-${idx}`}>
                  <line
                    x1={x}
                    y1={PAD_T}
                    x2={x}
                    y2={baseY}
                    stroke={col}
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    opacity="0.75"
                  />
                  <text
                    x={Math.min(width - PAD_R - 4, x + 3)}
                    y={PAD_T - 4}
                    fill={col}
                    className="evo-mono"
                    fontSize="8.5"
                  >
                    {ev.label}
                  </text>
                </g>
              );
            })}

            {/* Series fills & lines */}
            {samples.length > 1 && (
              <>
                <polygon points={herbArea} fill="var(--trophic-herbivore)" opacity="0.12" />
                <polygon points={carnArea} fill="var(--trophic-carnivore)" opacity="0.12" />
                <polyline
                  points={foodPts}
                  fill="none"
                  stroke="var(--trophic-food)"
                  strokeWidth="1.3"
                  strokeDasharray="4 3"
                  opacity="0.72"
                />
                <polyline
                  points={herbPts}
                  fill="none"
                  stroke="var(--trophic-herbivore)"
                  strokeWidth="1.9"
                />
                <polyline
                  points={carnPts}
                  fill="none"
                  stroke="var(--trophic-carnivore)"
                  strokeWidth="1.9"
                />
              </>
            )}

            {/* Hover crosshair */}
            {hoverIdx !== null && (
              <g data-testid="population-crosshair">
                <line
                  x1={activeX}
                  y1={PAD_T}
                  x2={activeX}
                  y2={baseY}
                  stroke="var(--accent-text)"
                  strokeWidth="1"
                  opacity="0.7"
                />
                <circle
                  cx={activeX}
                  cy={PAD_T + plotH - (activeSample.herbivoreCount / popMax) * plotH}
                  r="3.2"
                  fill="var(--trophic-herbivore)"
                />
                <circle
                  cx={activeX}
                  cy={PAD_T + plotH - (activeSample.carnivoreCount / popMax) * plotH}
                  r="3.2"
                  fill="var(--trophic-carnivore)"
                />
                <circle
                  cx={activeX}
                  cy={PAD_T + plotH - (activeSample.foodCount / foodMax) * plotH}
                  r="2.6"
                  fill="var(--trophic-food)"
                />
              </g>
            )}

            {/* X axis tick bounds */}
            <text x={PAD_L} y={height - 6} fill="var(--text-muted)" className="evo-mono" fontSize="9.5">
              t={minTick}
            </text>
            <text
              x={width - PAD_R}
              y={height - 6}
              textAnchor="end"
              fill="var(--text-muted)"
              className="evo-mono"
              fontSize="9.5"
            >
              t={maxTick}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
