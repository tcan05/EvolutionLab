import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { CladeNode, PhysicalTraits } from '../../engine/index.ts';
import { cladeCssColor } from '../../sandbox/clade-color.ts';
import { CloseIcon, FitIcon, PauseIcon, PlayIcon } from './Icons.tsx';
import { CladeDetailCard } from './PhylogenyTree.tsx';
import { BranchingTreeViewport } from './PhylogenyViewports.tsx';
import { FILTER_OPTIONS, usePhylogenyExplorer } from './usePhylogenyExplorer.ts';

interface EvolutionTreeModalProps {
  open: boolean;
  clades: readonly CladeNode[];
  currentTick: number;
  isRunning?: boolean;
  onTogglePlay?: () => void;
  pinnedCladeId: number | null;
  hoveredCladeId: number | null;
  inspectedCladeLiveTraits: PhysicalTraits | null;
  onHoverClade: (id: number | null) => void;
  onTogglePinClade: (id: number | null) => void;
  onLocateClade?: (id: number) => void;
  abGroup?: 'primary' | 'secondary';
  onChangeAbGroup?: (group: 'primary' | 'secondary') => void;
  onClose: () => void;
}

export function EvolutionTreeModal({
  open,
  clades,
  currentTick,
  isRunning,
  onTogglePlay,
  pinnedCladeId,
  hoveredCladeId,
  inspectedCladeLiveTraits,
  onHoverClade,
  onTogglePinClade,
  onLocateClade,
  abGroup,
  onChangeAbGroup,
  onClose,
}: EvolutionTreeModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const onHoverCladeRef = useRef(onHoverClade);
  onCloseRef.current = onClose;
  onHoverCladeRef.current = onHoverClade;

  const explorer = usePhylogenyExplorer(
    clades,
    currentTick,
    pinnedCladeId,
    hoveredCladeId,
    inspectedCladeLiveTraits,
  );
  const { resetAll, expandAncestors } = explorer;

  useEffect(() => {
    if (!open) {
      onHoverCladeRef.current(null);
      return;
    }
    resetAll();
    dialogRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onHoverCladeRef.current(null);
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      onHoverCladeRef.current(null);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, resetAll]);

  useEffect(() => {
    if (open && pinnedCladeId !== null) {
      expandAncestors(pinnedCladeId);
    }
  }, [open, pinnedCladeId, expandAncestors]);

  if (!open) return null;

  return createPortal(
    <div
      role="presentation"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-xs"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Evolution Tree Explorer"
        onClick={(e) => e.stopPropagation()}
        className="evo-inspector flex h-[86vh] w-[94vw] max-w-6xl flex-col rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden overscroll-contain outline-none"
      >
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Evolution Tree</h2>

            {onTogglePlay && isRunning !== undefined && (
              <button
                type="button"
                onClick={onTogglePlay}
                className="evo-pressable inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] evo-surface-btn"
              >
                {isRunning ? <PauseIcon className="h-3 w-3" /> : <PlayIcon className="h-3 w-3" />}
                <span>{isRunning ? 'Pause' : 'Play'}</span>
              </button>
            )}

            <span className="evo-mono text-[11px] text-[var(--text-muted)]">
              t={currentTick} · {explorer.livingRanked.length} living / {clades.length} total
            </span>

            {abGroup && onChangeAbGroup && (
              <div role="group" aria-label="A/B Experiment Population" className="flex items-center gap-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-void)]/70 p-0.5">
                {(['primary', 'secondary'] as const).map((group) => (
                  <button
                    key={group}
                    type="button"
                    aria-pressed={abGroup === group}
                    onClick={() => {
                      onChangeAbGroup(group);
                      explorer.resetAll();
                    }}
                    className={`evo-pressable rounded px-2 py-0.5 text-[11px] font-medium ${
                      abGroup === group
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {group === 'primary' ? 'Group A' : 'Group B'}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Clade visibility filter" className="flex items-center gap-1">
              {FILTER_OPTIONS.map(({ id, label }) => {
                const selected = explorer.filterMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      explorer.setFilterMode(id);
                      explorer.resetView();
                    }}
                    className={`evo-pressable rounded border px-2 py-0.5 text-[11px] font-medium evo-tabular ${
                      selected
                        ? 'border-[var(--accent-solid)]/55 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] evo-surface-btn hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {label} ({explorer.filterCounts[id]})
                  </button>
                );
              })}
            </div>

            {explorer.collapsedIds.size > 0 && (
              <button
                type="button"
                onClick={explorer.expandAll}
                className="evo-pressable evo-surface-btn rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Expand All
              </button>
            )}

            <button
              type="button"
              onClick={explorer.resetView}
              aria-label="Fit evolution tree to view"
              className="evo-pressable evo-surface-btn inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <FitIcon className="h-3.5 w-3.5" />
              <span>Fit</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close evolution tree"
              className="evo-pressable evo-surface-btn inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <CloseIcon className="h-3.5 w-3.5" />
              <span>Close</span>
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 flex flex-col md:flex-row gap-3 p-3 overflow-y-auto md:overflow-hidden evo-scroll">
          <div className="flex-1 min-w-0 min-h-[260px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/75 overflow-hidden">
            <BranchingTreeViewport
              layout={explorer.treeLayout}
              clades={explorer.visibleClades}
              activeId={explorer.activeId}
              ancestorChain={explorer.ancestorChain}
              zoom={explorer.zoom}
              pan={explorer.pan}
              onZoomChange={explorer.setZoom}
              onPanChange={explorer.setPan}
              onHoverClade={onHoverClade}
              onTogglePinClade={onTogglePinClade}
              onToggleCollapse={explorer.toggleCollapse}
            />
          </div>

          <aside className="w-full md:w-72 shrink-0 flex flex-col gap-3 md:min-h-0">
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/70 p-3">
              <CladeDetailCard
                inspectedClade={explorer.inspectedClade}
                parentClade={explorer.parentClade}
                traitsToShow={explorer.traitsToShow}
                isLiveTraits={explorer.isLiveTraits}
                pinnedCladeId={pinnedCladeId}
                onTogglePinClade={onTogglePinClade}
                onLocateClade={onLocateClade}
              />
            </div>

            <div className="flex-1 min-h-0 max-h-56 md:max-h-none rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/70 p-3 flex flex-col">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                Living Lineages ({explorer.livingRanked.length})
              </h3>
              <ul className="evo-scroll overscroll-contain mt-2 flex-1 min-h-0 overflow-y-auto space-y-1 pr-1">
                {explorer.livingRanked.map((c) => {
                  const selected = explorer.activeId === c.id;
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
                            className={`h-2 w-2 shrink-0 ${
                              c.diet === 'carnivore' ? 'rotate-45 rounded-[1px]' : 'rounded-full'
                            }`}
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
  );
}
