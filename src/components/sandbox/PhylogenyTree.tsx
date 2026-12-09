import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clamp, type CladeNode, type PhysicalTraits } from '../../engine/index.ts';
import { cladeCssColor } from '../../sandbox/clade-color.ts';
import {
  PHYLOGENY_PAD_X,
  PHYLOGENY_PLOT_WIDTH,
  computePhylogenyLayout,
  filterPhylogenyClades,
  type PhylogenyFilterMode,
  type PhylogenyLayout,
} from '../../sandbox/phylogeny-layout.ts';
import { useChartSize } from '../charts/useChartSize.ts';
import { CloseIcon, ExpandIcon, FitIcon } from './Icons.tsx';

interface PhylogenyTreeProps {
  clades: readonly CladeNode[];
  currentTick: number;
  pinnedCladeId: number | null;
  hoveredCladeId: number | null;
  inspectedCladeLiveTraits: PhysicalTraits | null;
  onHoverClade: (id: number | null) => void;
  onTogglePinClade: (id: number | null) => void;
}

const FILTER_OPTIONS: ReadonlyArray<{ id: PhylogenyFilterMode; label: string }> = [
  { id: 'alive-ancestors', label: 'Alive' },
  { id: 'major', label: 'Major' },
  { id: 'all', label: 'All' },
];

interface ViewportProps {
  layout: PhylogenyLayout;
  clades: readonly CladeNode[];
  activeId: number | null;
  zoom: number;
  pan: { x: number; y: number };
  onZoomChange: (nextZoom: number) => void;
  onPanChange: (nextPan: { x: number; y: number }) => void;
  onHoverClade: (id: number | null) => void;
  onTogglePinClade: (id: number | null) => void;
}

function PhylogenyViewport({
  layout,
  clades,
  activeId,
  zoom,
  pan,
  onZoomChange,
  onPanChange,
  onHoverClade,
  onTogglePinClade,
}: ViewportProps) {
  const { ref: containerRef, width: cw, height: ch } = useChartSize(680, 180);
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  const baseScale = useMemo(() => {
    const fitX = (cw - 24) / Math.max(1, layout.width + 64);
    const fitY = (ch - 22) / Math.max(1, layout.height);
    return clamp(Math.min(fitX, fitY), 0.72, 1.35);
  }, [cw, ch, layout.width, layout.height]);

  const effScale = baseScale * zoom;
  const contentW = (layout.width + 44) * effScale;
  const contentH = layout.height * effScale;
  const baseTx = contentW <= cw ? (cw - contentW) * 0.5 : 10;
  const baseTy = contentH <= ch - 18 ? (ch - 18 - contentH) * 0.5 : 6;
  const tx = baseTx + pan.x;
  const ty = baseTy + pan.y;

  const tickMarks = [0, Math.round(layout.maxTick * 0.5), layout.maxTick];

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      {clades.length === 0 ? (
        <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
          No clades recorded yet.
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${cw} ${ch}`}
          role="img"
          aria-label="Interactive clade phylogenetic tree"
          onWheel={(e) => {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
            onZoomChange(clamp(zoom * factor, 0.4, 4));
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
          }}
          onPointerMove={(e) => {
            if (!dragRef.current.active) return;
            const dx = e.clientX - dragRef.current.lastX;
            const dy = e.clientY - dragRef.current.lastY;
            dragRef.current.lastX = e.clientX;
            dragRef.current.lastY = e.clientY;
            onPanChange({ x: pan.x + dx, y: pan.y + dy });
          }}
          onPointerUp={() => {
            dragRef.current.active = false;
          }}
          onPointerLeave={() => {
            dragRef.current.active = false;
            onHoverClade(null);
          }}
          className="h-full w-full cursor-grab active:cursor-grabbing select-none"
        >
          <g transform={`translate(${tx.toFixed(1)}, ${ty.toFixed(1)}) scale(${effScale.toFixed(4)})`}>
            {/* Vertical time gridlines */}
            {tickMarks.map((tk, idx) => {
              const x = PHYLOGENY_PAD_X + (tk / layout.maxTick) * PHYLOGENY_PLOT_WIDTH;
              return (
                <line
                  key={`${tk}-${idx}`}
                  x1={x}
                  y1={8}
                  x2={x}
                  y2={Math.max(ch / effScale, layout.height)}
                  stroke="rgba(148, 163, 184, 0.1)"
                  strokeDasharray="3 3"
                  strokeWidth={1 / effScale}
                />
              );
            })}

            {/* Parent-child vertical connectors */}
            {layout.edges.map((edge) => (
              <line
                key={`${edge.parentId}-${edge.childId}`}
                x1={edge.x1}
                y1={edge.y1}
                x2={edge.x2}
                y2={edge.y2}
                stroke="rgba(148, 163, 184, 0.35)"
                strokeWidth={1.25 / Math.max(0.85, effScale * 0.7)}
              />
            ))}

            {/* Clade horizontal lineages */}
            {layout.nodes.map(({ clade, startX, endX, y }) => {
              const isAlive = clade.currentPopulation > 0;
              const isHighlighted = activeId === clade.id;
              const color = cladeCssColor(clade.diet, clade.id, isAlive ? 64 : 46, 1);
              const popWidth = isAlive
                ? 2.2 + Math.min(3.0, Math.log2(1 + clade.currentPopulation) * 0.85)
                : 1.4;
              const strokeWidth = isHighlighted ? Math.max(3.4, popWidth + 1.1) : popWidth;
              const showLabel =
                isAlive || clade.parentId === null || isHighlighted || effScale >= 1.15;

              return (
                <g
                  key={clade.id}
                  opacity={isAlive || isHighlighted ? 1 : 0.38}
                  className="cursor-pointer"
                  onPointerEnter={() => onHoverClade(clade.id)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePinClade(clade.id);
                  }}
                >
                  <line x1={startX} y1={y} x2={endX} y2={y} stroke="transparent" strokeWidth="14" />
                  <line
                    x1={startX}
                    y1={y}
                    x2={endX}
                    y2={y}
                    stroke={color}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                  />
                  <circle
                    cx={startX}
                    cy={y}
                    r={isHighlighted ? 4.2 : 3}
                    fill={color}
                    stroke="var(--bg-void)"
                    strokeWidth="1"
                  />
                  {isAlive ? (
                    <circle cx={endX} cy={y} r={isHighlighted ? 4.2 : 2.9} fill={color} />
                  ) : (
                    <line
                      x1={endX}
                      y1={y - 3}
                      x2={endX}
                      y2={y + 3}
                      stroke={color}
                      strokeWidth="1.4"
                    />
                  )}
                  {showLabel && (
                    <text
                      x={endX + 6}
                      y={y + 3.5}
                      fill={isHighlighted ? 'var(--text-primary)' : 'var(--text-secondary)'}
                      className="evo-mono pointer-events-none"
                      fontSize={Math.max(8, Math.round(10 / Math.max(0.85, Math.min(1.25, effScale))))}
                    >
                      C{clade.id} ({clade.currentPopulation})
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          {/* Bottom fixed time markers aligned with X transform */}
          <g className="pointer-events-none">
            {tickMarks.map((tk, idx) => {
              const x = tx + (PHYLOGENY_PAD_X + (tk / layout.maxTick) * PHYLOGENY_PLOT_WIDTH) * effScale;
              if (x < 12 || x > cw - 12) return null;
              return (
                <text
                  key={`lbl-${tk}-${idx}`}
                  x={x}
                  y={ch - 5}
                  textAnchor={idx === 0 ? 'start' : idx === tickMarks.length - 1 ? 'end' : 'middle'}
                  fill="var(--text-muted)"
                  className="evo-mono"
                  fontSize="9"
                >
                  t={tk}
                </text>
              );
            })}
          </g>
        </svg>
      )}
    </div>
  );
}

function CladeDetailCard({
  inspectedClade,
  traitsToShow,
  pinnedCladeId,
  onTogglePinClade,
}: {
  inspectedClade: CladeNode | null;
  traitsToShow: PhysicalTraits | null;
  pinnedCladeId: number | null;
  onTogglePinClade: (id: number | null) => void;
}) {
  if (!inspectedClade) {
    return (
      <p className="text-xs text-[var(--text-muted)]">Click any clade branch to inspect its lineage.</p>
    );
  }

  return (
    <div className="flex flex-col justify-between gap-2 text-xs">
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[var(--text-primary)] evo-tabular">
            Clade #{inspectedClade.id}
          </span>
          <span
            className="rounded px-1.5 py-0.5 text-[10px] font-medium capitalize"
            style={{
              backgroundColor: cladeCssColor(inspectedClade.diet, inspectedClade.id, 42, 0.22),
              color: cladeCssColor(inspectedClade.diet, inspectedClade.id, 72, 1),
            }}
          >
            {inspectedClade.diet}
          </span>
        </div>

        <dl className="mt-2 space-y-1 text-[11px]">
          <div className="flex justify-between">
            <dt className="text-[var(--text-muted)]">Founding Gen</dt>
            <dd className="evo-mono text-[var(--text-primary)]">{inspectedClade.foundingGeneration}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[var(--text-muted)]">Span (Ticks)</dt>
            <dd className="evo-mono text-[var(--text-primary)]">
              {inspectedClade.birthTick}–{inspectedClade.extinctionTick ?? 'Live'}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[var(--text-muted)]">Pop / Peak</dt>
            <dd className="evo-mono text-[var(--text-primary)]">
              {inspectedClade.currentPopulation} / {inspectedClade.peakPopulation}
            </dd>
          </div>
        </dl>

        {traitsToShow && (
          <dl className="mt-2 border-t border-[var(--border-subtle)] pt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
            <div className="flex justify-between">
              <dt className="text-[var(--text-muted)]">Spd</dt>
              <dd className="evo-mono text-[var(--text-primary)]">{traitsToShow.speed.toFixed(0)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--text-muted)]">Size</dt>
              <dd className="evo-mono text-[var(--text-primary)]">{traitsToShow.size.toFixed(1)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--text-muted)]">Vis</dt>
              <dd className="evo-mono text-[var(--text-primary)]">{traitsToShow.visionRange.toFixed(0)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--text-muted)]">Eff</dt>
              <dd className="evo-mono text-[var(--text-primary)]">
                {(traitsToShow.energyEfficiency * 100).toFixed(0)}%
              </dd>
            </div>
          </dl>
        )}
      </div>

      <button
        type="button"
        onClick={() =>
          onTogglePinClade(pinnedCladeId === inspectedClade.id ? null : inspectedClade.id)
        }
        className={`evo-pressable w-full rounded-md border py-1 text-[11px] font-medium ${
          pinnedCladeId === inspectedClade.id
            ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] evo-surface-btn'
        }`}
      >
        {pinnedCladeId === inspectedClade.id ? 'Clear Spotlight' : 'Spotlight on Canvas'}
      </button>
    </div>
  );
}

export function PhylogenyTree({
  clades,
  currentTick,
  pinnedCladeId,
  hoveredCladeId,
  inspectedCladeLiveTraits,
  onHoverClade,
  onTogglePinClade,
}: PhylogenyTreeProps) {
  const [filterMode, setFilterMode] = useState<PhylogenyFilterMode>('alive-ancestors');
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [expanded]);

  const filterCounts = useMemo(
    () => ({
      'alive-ancestors': filterPhylogenyClades(clades, 'alive-ancestors', pinnedCladeId).length,
      major: filterPhylogenyClades(clades, 'major', pinnedCladeId).length,
      all: clades.length,
    }),
    [clades, pinnedCladeId],
  );

  const visibleClades = useMemo(
    () => filterPhylogenyClades(clades, filterMode, pinnedCladeId),
    [clades, filterMode, pinnedCladeId],
  );

  const layout = useMemo(
    () => computePhylogenyLayout(visibleClades, currentTick),
    [visibleClades, currentTick],
  );

  const activeId = hoveredCladeId ?? pinnedCladeId;
  const inspectedClade = useMemo(() => {
    if (activeId !== null) {
      return clades.find((c) => c.id === activeId) ?? null;
    }
    const living = clades.filter((c) => c.currentPopulation > 0);
    if (living.length === 0) return clades[0] ?? null;
    return living.reduce((best, c) => (c.currentPopulation > best.currentPopulation ? c : best));
  }, [activeId, clades]);

  const livingRanked = useMemo(
    () =>
      clades
        .filter((c) => c.currentPopulation > 0)
        .sort((a, b) => b.currentPopulation - a.currentPopulation || a.id - b.id),
    [clades],
  );

  const traitsToShow =
    activeId !== null && inspectedCladeLiveTraits
      ? inspectedCladeLiveTraits
      : inspectedClade?.founderTraits ?? null;

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const renderFilterPills = () => (
    <div role="group" aria-label="Clade visibility filter" className="flex items-center gap-1">
      {FILTER_OPTIONS.map(({ id, label }) => {
        const selected = filterMode === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={selected}
            onClick={() => {
              setFilterMode(id);
              resetView();
            }}
            className={`evo-pressable rounded border px-1.5 py-0.5 text-[10px] font-medium evo-tabular ${
              selected
                ? 'border-[var(--accent-solid)]/55 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 text-[var(--text-secondary)] evo-surface-btn hover:text-[var(--text-primary)]'
            }`}
          >
            {label} ({filterCounts[id]})
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="flex h-full gap-3 min-h-0">
      <div className="relative flex-1 min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/65 overflow-hidden">
        <div className="absolute top-2 left-2 right-2 z-10 flex items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto">{renderFilterPills()}</div>
          <div className="pointer-events-auto flex items-center gap-1">
            <button
              type="button"
              onClick={resetView}
              aria-label="Reset phylogeny tree zoom"
              className="evo-pressable evo-surface-btn inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-2 py-0.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <FitIcon className="h-3 w-3" />
              <span>Fit</span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetView();
                setExpanded(true);
              }}
              aria-label="Expand phylogeny tree explorer"
              className="evo-pressable evo-surface-btn inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-2 py-0.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ExpandIcon className="h-3 w-3" />
              <span>Expand</span>
            </button>
          </div>
        </div>

        <PhylogenyViewport
          layout={layout}
          clades={visibleClades}
          activeId={activeId}
          zoom={zoom}
          pan={pan}
          onZoomChange={setZoom}
          onPanChange={setPan}
          onHoverClade={onHoverClade}
          onTogglePinClade={onTogglePinClade}
        />
      </div>

      {/* Selected / Hovered Clade Summary */}
      <div className="w-60 shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/65 p-3 flex flex-col justify-between">
        <CladeDetailCard
          inspectedClade={inspectedClade}
          traitsToShow={traitsToShow}
          pinnedCladeId={pinnedCladeId}
          onTogglePinClade={onTogglePinClade}
        />
      </div>

      {/* Expanded Phylogeny Explorer Modal */}
      {expanded &&
        createPortal(
          <div
            role="presentation"
            onClick={() => setExpanded(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Expanded phylogenetic tree"
              onClick={(e) => e.stopPropagation()}
              className="flex h-[84vh] w-[92vw] max-w-6xl flex-col rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
            >
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
                <div className="flex items-center gap-3">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Phylogenetic Clade Explorer
                  </h2>
                  {renderFilterPills()}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={resetView}
                    aria-label="Fit expanded phylogeny tree"
                    className="evo-pressable evo-surface-btn inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <FitIcon className="h-3.5 w-3.5" />
                    <span>Fit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpanded(false)}
                    aria-label="Close expanded phylogeny tree"
                    className="evo-pressable evo-surface-btn inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <CloseIcon className="h-3.5 w-3.5" />
                    <span>Close</span>
                  </button>
                </div>
              </header>

              <div className="flex-1 min-h-0 flex flex-col md:flex-row gap-3 p-3">
                <div className="flex-1 min-w-0 min-h-[260px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/75 overflow-hidden">
                  <PhylogenyViewport
                    layout={layout}
                    clades={visibleClades}
                    activeId={activeId}
                    zoom={zoom}
                    pan={pan}
                    onZoomChange={setZoom}
                    onPanChange={setPan}
                    onHoverClade={onHoverClade}
                    onTogglePinClade={onTogglePinClade}
                  />
                </div>

                <aside className="w-full md:w-72 shrink-0 flex flex-col gap-3 min-h-0">
                  <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/70 p-3">
                    <CladeDetailCard
                      inspectedClade={inspectedClade}
                      traitsToShow={traitsToShow}
                      pinnedCladeId={pinnedCladeId}
                      onTogglePinClade={onTogglePinClade}
                    />
                  </div>

                  <div className="flex-1 min-h-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/70 p-3 flex flex-col">
                    <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                      Living Lineages ({livingRanked.length})
                    </h3>
                    <ul className="evo-scroll mt-2 flex-1 min-h-0 overflow-y-auto space-y-1 pr-1">
                      {livingRanked.map((c) => {
                        const selected = activeId === c.id;
                        const dotCol = cladeCssColor(c.diet, c.id, 64, 1);
                        return (
                          <li key={c.id}>
                            <button
                              type="button"
                              onMouseEnter={() => onHoverClade(c.id)}
                              onMouseLeave={() => onHoverClade(null)}
                              onClick={() => onTogglePinClade(pinnedCladeId === c.id ? null : c.id)}
                              className={`w-full flex items-center justify-between gap-2 rounded-md border px-2 py-1 text-left text-xs ${
                                selected
                                  ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                                  : 'border-transparent text-[var(--text-secondary)] evo-surface-btn hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <span
                                  aria-hidden="true"
                                  className="h-2 w-2 shrink-0 rounded-full"
                                  style={{ backgroundColor: dotCol }}
                                />
                                <span className="evo-mono truncate">Clade #{c.id}</span>
                              </span>
                              <span className="evo-mono text-[11px] text-[var(--text-muted)]">
                                {c.currentPopulation}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </aside>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
