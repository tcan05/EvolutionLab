import { useCallback, useEffect, useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { clamp, type CladeNode } from '../../engine/index.ts';
import { cladeCssColor } from '../../sandbox/clade-color.ts';
import {
  PHYLOGENY_PAD_X,
  PHYLOGENY_PLOT_WIDTH,
  TREE_NODE_HALF_H,
  type BranchingTreeLayout,
  type PhylogenyLayout,
} from '../../sandbox/phylogeny-layout.ts';
import { useChartSize } from '../charts/useChartSize.ts';

interface PanZoomState {
  zoom: number;
  pan: { x: number; y: number };
}

function usePanZoomGestures(
  containerRef: React.RefObject<HTMLDivElement | null>,
  baseScale: number,
  baseTx: number,
  baseTy: number,
  state: PanZoomState,
  onZoomChange: (nextZoom: number) => void,
  onPanChange: (nextPan: { x: number; y: number }) => void,
  onHoverClade: (id: number | null) => void,
) {
  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    didDrag: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    didDrag: false,
  });

  const latestRef = useRef({
    baseScale,
    baseTx,
    baseTy,
    zoom: state.zoom,
    pan: state.pan,
    onZoomChange,
    onPanChange,
  });
  latestRef.current = {
    baseScale,
    baseTx,
    baseTy,
    zoom: state.zoom,
    pan: state.pan,
    onZoomChange,
    onPanChange,
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const {
        baseScale: bScale,
        baseTx: bTx,
        baseTy: bTy,
        zoom: curZoom,
        pan: curPan,
        onZoomChange: setZoom,
        onPanChange: setPan,
      } = latestRef.current;

      const rect = el.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      const curEff = bScale * curZoom;
      const worldX = (sx - (bTx + curPan.x)) / curEff;
      const worldY = (sy - (bTy + curPan.y)) / curEff;

      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
      const nextZoom = clamp(curZoom * factor, 0.3, 4.5);
      const nextEff = bScale * nextZoom;
      const nextPan = {
        x: sx - worldX * nextEff - bTx,
        y: sy - worldY * nextEff - bTy,
      };

      latestRef.current.zoom = nextZoom;
      latestRef.current.pan = nextPan;
      setZoom(nextZoom);
      setPan(nextPan);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [containerRef]);

  const finishDrag = (el: SVGSVGElement, pointerId: number, resetDidDrag: boolean) => {
    if (el.hasPointerCapture?.(pointerId)) {
      el.releasePointerCapture(pointerId);
    }
    dragRef.current.active = false;
    dragRef.current.pointerId = null;
    if (resetDidDrag) {
      dragRef.current.didDrag = false;
    }
  };

  const pointerHandlers = {
    onPointerDown: (e: ReactPointerEvent<SVGSVGElement>) => {
      if (e.button !== 0) return;
      dragRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        didDrag: false,
      };
    },
    onPointerMove: (e: ReactPointerEvent<SVGSVGElement>) => {
      const drag = dragRef.current;
      if (!drag.active || e.pointerId !== drag.pointerId) return;

      if (!drag.didDrag) {
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4) return;
        drag.didDrag = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }

      const dx = e.clientX - drag.lastX;
      const dy = e.clientY - drag.lastY;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      const nextPan = {
        x: latestRef.current.pan.x + dx,
        y: latestRef.current.pan.y + dy,
      };
      latestRef.current.pan = nextPan;
      latestRef.current.onPanChange(nextPan);
    },
    onPointerUp: (e: ReactPointerEvent<SVGSVGElement>) => {
      if (e.pointerId !== dragRef.current.pointerId) return;
      finishDrag(e.currentTarget, e.pointerId, false);
    },
    onPointerCancel: (e: ReactPointerEvent<SVGSVGElement>) => {
      if (e.pointerId !== dragRef.current.pointerId) return;
      finishDrag(e.currentTarget, e.pointerId, true);
    },
    onClickCapture: (e: React.MouseEvent<SVGSVGElement>) => {
      if (dragRef.current.didDrag) {
        dragRef.current.didDrag = false;
        e.stopPropagation();
        e.preventDefault();
      }
    },
    onPointerLeave: (e: ReactPointerEvent<SVGSVGElement>) => {
      if (dragRef.current.active && dragRef.current.pointerId !== null) {
        if (e.currentTarget.hasPointerCapture?.(dragRef.current.pointerId)) return;
        dragRef.current.active = false;
        dragRef.current.pointerId = null;
      }
      onHoverClade(null);
    },
  };

  return pointerHandlers;
}

interface BranchingTreeViewportProps {
  layout: BranchingTreeLayout;
  clades: readonly CladeNode[];
  activeId: number | null;
  ancestorChain: ReadonlySet<number>;
  zoom: number;
  pan: { x: number; y: number };
  onZoomChange: (nextZoom: number) => void;
  onPanChange: (nextPan: { x: number; y: number }) => void;
  onHoverClade: (id: number | null) => void;
  onTogglePinClade: (id: number | null) => void;
  onToggleCollapse: (id: number) => void;
}

const PILL_W = 112;
const PILL_H = TREE_NODE_HALF_H * 2;

export function BranchingTreeViewport({
  layout,
  clades,
  activeId,
  ancestorChain,
  zoom,
  pan,
  onZoomChange,
  onPanChange,
  onHoverClade,
  onTogglePinClade,
  onToggleCollapse,
}: BranchingTreeViewportProps) {
  const { ref: sizeRef, width: cw, height: ch } = useChartSize(680, 220);
  const divRef = useRef<HTMLDivElement | null>(null);
  const setContainerRef = useCallback(
    (node: HTMLDivElement | null) => {
      divRef.current = node;
      sizeRef(node);
    },
    [sizeRef],
  );

  const baseScale = useMemo(() => {
    const fitX = (cw - 24) / Math.max(1, layout.width);
    const fitY = (ch - 20) / Math.max(1, layout.height);
    return clamp(Math.min(fitX, fitY), 0.42, 1.2);
  }, [cw, ch, layout.width, layout.height]);

  const effScale = baseScale * zoom;
  const baseW = layout.width * baseScale;
  const baseH = layout.height * baseScale;
  const baseTx = baseW <= cw ? (cw - baseW) * 0.5 : 12;
  const baseTy = baseH <= ch ? (ch - baseH) * 0.5 : 10;
  const tx = baseTx + pan.x;
  const ty = baseTy + pan.y;

  const pointerHandlers = usePanZoomGestures(
    divRef,
    baseScale,
    baseTx,
    baseTy,
    { zoom, pan },
    onZoomChange,
    onPanChange,
    onHoverClade,
  );

  const hasHighlight = activeId !== null && ancestorChain.size > 0;

  return (
    <div ref={setContainerRef} className="relative h-full w-full overflow-hidden">
      {clades.length === 0 ? (
        <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
          No clades recorded yet.
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${cw} ${ch}`}
          role="img"
          aria-label="Branching evolutionary tree"
          {...pointerHandlers}
          className="h-full w-full cursor-grab active:cursor-grabbing select-none touch-none"
        >
          <g transform={`translate(${tx.toFixed(1)}, ${ty.toFixed(1)}) scale(${effScale.toFixed(4)})`}>
            {/* Smooth vertical Bezier branches */}
            {layout.edges.map((edge) => {
              const midY = 0.5 * (edge.y1 + edge.y2);
              const d = `M ${edge.x1} ${edge.y1} C ${edge.x1} ${midY}, ${edge.x2} ${midY}, ${edge.x2} ${edge.y2}`;
              const onActivePath =
                hasHighlight && ancestorChain.has(edge.parentId) && ancestorChain.has(edge.childId);
              const baseStroke = cladeCssColor(
                edge.diet,
                edge.childId,
                onActivePath || edge.isAlivePath ? 64 : 44,
                1,
              );
              const popWeight = edge.isAlivePath
                ? 1.7 + Math.min(2.4, Math.log2(1 + edge.childPopulation) * 0.65)
                : 1.25;
              const strokeWidth = onActivePath ? popWeight + 1.25 : popWeight;
              const opacity = hasHighlight
                ? onActivePath
                  ? 1
                  : 0.22
                : edge.isAlivePath
                  ? 0.85
                  : 0.34;

              return (
                <path
                  key={`${edge.parentId}-${edge.childId}`}
                  d={d}
                  fill="none"
                  stroke={baseStroke}
                  strokeWidth={strokeWidth}
                  strokeDasharray={edge.isAlivePath ? undefined : '4 4'}
                  opacity={opacity}
                  strokeLinecap="round"
                />
              );
            })}

            {/* Clade node pills */}
            {layout.nodes.map((node) => {
              const { clade, x, y, childCount, isCollapsed, hiddenDescendantCount, traitBadges } =
                node;
              const isAlive = clade.currentPopulation > 0;
              const isSelected = activeId === clade.id;
              const isAncestor = hasHighlight && ancestorChain.has(clade.id);
              const dimmed = hasHighlight && !isAncestor;
              const color = cladeCssColor(clade.diet, clade.id, isAlive ? 64 : 46, 1);
              const badgeText = traitBadges.slice(0, 2).join(' · ');

              return (
                <g
                  key={clade.id}
                  transform={`translate(${x}, ${y})`}
                  opacity={dimmed ? 0.34 : isAlive || isAncestor ? 1 : 0.62}
                  className="cursor-pointer"
                  onPointerEnter={() => onHoverClade(clade.id)}
                  onPointerLeave={() => onHoverClade(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePinClade(clade.id);
                  }}
                >
                  <rect
                    x={-PILL_W * 0.5}
                    y={-TREE_NODE_HALF_H}
                    width={PILL_W}
                    height={PILL_H}
                    rx={8}
                    fill={isSelected ? 'rgba(20, 36, 48, 0.96)' : 'rgba(13, 22, 31, 0.92)'}
                    stroke={isSelected ? '#67e8f9' : isAncestor ? color : 'rgba(148, 163, 184, 0.32)'}
                    strokeWidth={isSelected ? 1.8 : isAncestor ? 1.4 : 1}
                  />

                  {/* Diet glyph */}
                  {clade.diet === 'carnivore' ? (
                    <rect
                      x={-PILL_W * 0.5 + 10}
                      y={-4.5}
                      width={7}
                      height={7}
                      rx={1.2}
                      transform={`rotate(45 ${-PILL_W * 0.5 + 13.5} -1)`}
                      fill={color}
                    />
                  ) : (
                    <circle cx={-PILL_W * 0.5 + 13} cy={-1} r={3.8} fill={color} />
                  )}

                  {/* Clade ID & live pop */}
                  <text
                    x={-PILL_W * 0.5 + 22}
                    y={-2}
                    fill="var(--text-primary)"
                    className="evo-mono pointer-events-none"
                    fontSize="10.5"
                    fontWeight="600"
                  >
                    C{clade.id}
                  </text>
                  <text
                    x={PILL_W * 0.5 - 8}
                    y={-2}
                    textAnchor="end"
                    fill={isAlive ? color : 'var(--text-muted)'}
                    className="evo-mono pointer-events-none"
                    fontSize="10"
                    fontWeight="600"
                  >
                    {isAlive ? clade.currentPopulation : '†'}
                  </text>

                  {/* Trait divergence micro-tag */}
                  {badgeText && (
                    <text
                      x={0}
                      y={12}
                      textAnchor="middle"
                      fill="var(--text-secondary)"
                      className="evo-mono pointer-events-none"
                      fontSize="8.5"
                    >
                      {badgeText}
                    </text>
                  )}

                  {/* Collapse / expand children handle */}
                  {childCount > 0 && (
                    <g
                      transform={`translate(0, ${TREE_NODE_HALF_H})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleCollapse(clade.id);
                      }}
                    >
                      <rect
                        x={isCollapsed ? -16 : -9}
                        y={-7}
                        width={isCollapsed ? 32 : 18}
                        height={14}
                        rx={7}
                        fill="var(--bg-elevated)"
                        stroke="var(--border-strong)"
                        strokeWidth={1}
                      />
                      <text
                        x={0}
                        y={3}
                        textAnchor="middle"
                        fill="var(--text-primary)"
                        className="evo-mono pointer-events-none"
                        fontSize="8.5"
                        fontWeight="600"
                      >
                        {isCollapsed ? `+${hiddenDescendantCount}` : '−'}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      )}
    </div>
  );
}

interface ChronogramViewportProps {
  layout: PhylogenyLayout;
  clades: readonly CladeNode[];
  activeId: number | null;
  ancestorChain: ReadonlySet<number>;
  zoom: number;
  pan: { x: number; y: number };
  onZoomChange: (nextZoom: number) => void;
  onPanChange: (nextPan: { x: number; y: number }) => void;
  onHoverClade: (id: number | null) => void;
  onTogglePinClade: (id: number | null) => void;
}

export function ChronogramViewport({
  layout,
  clades,
  activeId,
  ancestorChain,
  zoom,
  pan,
  onZoomChange,
  onPanChange,
  onHoverClade,
  onTogglePinClade,
}: ChronogramViewportProps) {
  const { ref: sizeRef, width: cw, height: ch } = useChartSize(680, 180);
  const divRef = useRef<HTMLDivElement | null>(null);
  const setContainerRef = useCallback(
    (node: HTMLDivElement | null) => {
      divRef.current = node;
      sizeRef(node);
    },
    [sizeRef],
  );

  const baseScale = useMemo(() => {
    const fitX = (cw - 24) / Math.max(1, layout.width + 64);
    const fitY = (ch - 22) / Math.max(1, layout.height);
    return clamp(Math.min(fitX, fitY), 0.72, 1.35);
  }, [cw, ch, layout.width, layout.height]);

  const effScale = baseScale * zoom;
  const baseW = (layout.width + 44) * baseScale;
  const baseH = layout.height * baseScale;
  const baseTx = baseW <= cw ? (cw - baseW) * 0.5 : 10;
  const baseTy = baseH <= ch - 18 ? (ch - 18 - baseH) * 0.5 : 6;
  const tx = baseTx + pan.x;
  const ty = baseTy + pan.y;

  const pointerHandlers = usePanZoomGestures(
    divRef,
    baseScale,
    baseTx,
    baseTy,
    { zoom, pan },
    onZoomChange,
    onPanChange,
    onHoverClade,
  );

  const tickMarks = [0, Math.round(layout.maxTick * 0.5), layout.maxTick];
  const hasHighlight = activeId !== null && ancestorChain.size > 0;

  return (
    <div ref={setContainerRef} className="relative h-full w-full overflow-hidden">
      {clades.length === 0 ? (
        <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
          No clades recorded yet.
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${cw} ${ch}`}
          role="img"
          aria-label="Interactive clade phylogenetic timeline"
          {...pointerHandlers}
          className="h-full w-full cursor-grab active:cursor-grabbing select-none touch-none"
        >
          <g transform={`translate(${tx.toFixed(1)}, ${ty.toFixed(1)}) scale(${effScale.toFixed(4)})`}>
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

            {layout.edges.map((edge) => {
              const onPath =
                hasHighlight && ancestorChain.has(edge.parentId) && ancestorChain.has(edge.childId);
              return (
                <line
                  key={`${edge.parentId}-${edge.childId}`}
                  x1={edge.x1}
                  y1={edge.y1}
                  x2={edge.x2}
                  y2={edge.y2}
                  stroke={onPath ? 'rgba(103, 232, 249, 0.85)' : 'rgba(148, 163, 184, 0.35)'}
                  strokeWidth={(onPath ? 1.8 : 1.25) / Math.max(0.85, effScale * 0.7)}
                />
              );
            })}

            {layout.nodes.map(({ clade, startX, endX, y }) => {
              const isAlive = clade.currentPopulation > 0;
              const isHighlighted = activeId === clade.id;
              const isAncestor = hasHighlight && ancestorChain.has(clade.id);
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
                  opacity={
                    hasHighlight ? (isAncestor ? 1 : 0.25) : isAlive || isHighlighted ? 1 : 0.38
                  }
                  className="cursor-pointer"
                  onPointerEnter={() => onHoverClade(clade.id)}
                  onPointerLeave={() => onHoverClade(null)}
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
