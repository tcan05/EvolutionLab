import { useState } from 'react';
import type { CladeNode, DivergenceReason, PhysicalTraits } from '../../engine/index.ts';
import { cladeCssColor } from '../../sandbox/clade-color.ts';
import { EvolutionTreeModal } from './EvolutionTreeModal.tsx';
import { ExpandIcon, FitIcon, LocateIcon } from './Icons.tsx';
import { ChronogramViewport } from './PhylogenyViewports.tsx';
import { FILTER_OPTIONS, usePhylogenyExplorer } from './usePhylogenyExplorer.ts';

interface PhylogenyTreeProps {
  clades: readonly CladeNode[];
  currentTick: number;
  pinnedCladeId: number | null;
  hoveredCladeId: number | null;
  inspectedCladeLiveTraits: PhysicalTraits | null;
  onHoverClade: (id: number | null) => void;
  onTogglePinClade: (id: number | null) => void;
  onLocateClade?: (id: number) => void;
  onRequestExpand?: () => void;
}

function reasonLabel(reason: DivergenceReason): string {
  if (reason === 'diet') return 'Diet Shift';
  if (reason === 'neural') return 'Neural Shift';
  if (reason === 'traits') return 'Trait Shift';
  return 'Root';
}

function formatDelta(val: number, decimals: number): string | null {
  if (Math.abs(val) < (decimals === 0 ? 1 : 0.1)) return null;
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(decimals)}`;
}

export function CladeDetailCard({
  inspectedClade,
  parentClade,
  traitsToShow,
  isLiveTraits,
  pinnedCladeId,
  onTogglePinClade,
  onLocateClade,
}: {
  inspectedClade: CladeNode | null;
  parentClade?: CladeNode | null;
  traitsToShow: PhysicalTraits | null;
  isLiveTraits?: boolean;
  pinnedCladeId: number | null;
  onTogglePinClade: (id: number | null) => void;
  onLocateClade?: (id: number) => void;
}) {
  if (!inspectedClade) {
    return (
      <p className="text-xs text-[var(--text-muted)]">Click any clade branch to inspect its lineage.</p>
    );
  }

  const spdDelta =
    !isLiveTraits && parentClade
      ? formatDelta(inspectedClade.founderTraits.speed - parentClade.founderTraits.speed, 0)
      : null;
  const sizeDelta =
    !isLiveTraits && parentClade
      ? formatDelta(inspectedClade.founderTraits.size - parentClade.founderTraits.size, 1)
      : null;
  const visDelta =
    !isLiveTraits && parentClade
      ? formatDelta(
          inspectedClade.founderTraits.visionRange - parentClade.founderTraits.visionRange,
          0,
        )
      : null;
  const effDelta =
    !isLiveTraits && parentClade
      ? formatDelta(
          (inspectedClade.founderTraits.energyEfficiency -
            parentClade.founderTraits.energyEfficiency) *
            100,
          0,
        )
      : null;

  return (
    <div className="flex flex-col justify-between gap-2 text-xs">
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[var(--text-primary)] evo-tabular">
            Clade #{inspectedClade.id}
          </span>
          <div className="flex items-center gap-1">
            <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
              {reasonLabel(inspectedClade.divergenceReason)}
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
            <dt className="text-[var(--text-muted)]">Pop / Peak / Born</dt>
            <dd className="evo-mono text-[var(--text-primary)]">
              {inspectedClade.currentPopulation} / {inspectedClade.peakPopulation} /{' '}
              {inspectedClade.totalBorn}
            </dd>
          </div>
        </dl>

        {traitsToShow && (
          <dl className="mt-2 border-t border-[var(--border-subtle)] pt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
            <div className="flex justify-between gap-1">
              <dt className="text-[var(--text-muted)]">Spd</dt>
              <dd className="evo-mono text-[var(--text-primary)]">
                {traitsToShow.speed.toFixed(0)}
                {spdDelta && <span className="ml-1 text-[10px] text-[var(--accent-text)]">{spdDelta}</span>}
              </dd>
            </div>
            <div className="flex justify-between gap-1">
              <dt className="text-[var(--text-muted)]">Size</dt>
              <dd className="evo-mono text-[var(--text-primary)]">
                {traitsToShow.size.toFixed(1)}
                {sizeDelta && <span className="ml-1 text-[10px] text-[var(--accent-text)]">{sizeDelta}</span>}
              </dd>
            </div>
            <div className="flex justify-between gap-1">
              <dt className="text-[var(--text-muted)]">Vis</dt>
              <dd className="evo-mono text-[var(--text-primary)]">
                {traitsToShow.visionRange.toFixed(0)}
                {visDelta && <span className="ml-1 text-[10px] text-[var(--accent-text)]">{visDelta}</span>}
              </dd>
            </div>
            <div className="flex justify-between gap-1">
              <dt className="text-[var(--text-muted)]">Eff</dt>
              <dd className="evo-mono text-[var(--text-primary)]">
                {(traitsToShow.energyEfficiency * 100).toFixed(0)}%
                {effDelta && <span className="ml-1 text-[10px] text-[var(--accent-text)]">{effDelta}%</span>}
              </dd>
            </div>
          </dl>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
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

        {onLocateClade && inspectedClade.currentPopulation > 0 && (
          <button
            type="button"
            onClick={() => onLocateClade(inspectedClade.id)}
            className="evo-pressable evo-surface-btn inline-flex w-full items-center justify-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1 text-[11px] font-medium text-[var(--text-primary)]"
          >
            <LocateIcon className="h-3 w-3 text-[var(--accent-text)]" />
            <span>Locate on Canvas</span>
          </button>
        )}
      </div>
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
  onLocateClade,
  onRequestExpand,
}: PhylogenyTreeProps) {
  const [localExpanded, setLocalExpanded] = useState(false);
  const explorer = usePhylogenyExplorer(
    clades,
    currentTick,
    pinnedCladeId,
    hoveredCladeId,
    inspectedCladeLiveTraits,
  );

  return (
    <div className="flex h-full gap-3 min-h-0">
      <div className="flex flex-col flex-1 min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/65 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/75 px-2.5 py-1.5 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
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
                    className={`evo-pressable rounded border px-1.5 py-0.5 text-[10px] font-medium evo-tabular ${
                      selected
                        ? 'border-[var(--accent-solid)]/55 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 text-[var(--text-secondary)] evo-surface-btn hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {label} ({explorer.filterCounts[id]})
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={explorer.resetView}
              aria-label="Reset phylogeny timeline zoom"
              className="evo-pressable evo-surface-btn inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-2 py-0.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <FitIcon className="h-3 w-3" />
              <span>Fit</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (onRequestExpand) onRequestExpand();
                else setLocalExpanded(true);
              }}
              aria-label="Expand evolution tree explorer"
              className="evo-pressable evo-surface-btn inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-2 py-0.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ExpandIcon className="h-3 w-3" />
              <span>Expand</span>
            </button>
          </div>
        </div>

        <div className="relative flex-1 min-h-0">
          <ChronogramViewport
            layout={explorer.timelineLayout}
            clades={explorer.visibleClades}
            activeId={explorer.activeId}
            ancestorChain={explorer.ancestorChain}
            zoom={explorer.zoom}
            pan={explorer.pan}
            onZoomChange={explorer.setZoom}
            onPanChange={explorer.setPan}
            onHoverClade={onHoverClade}
            onTogglePinClade={onTogglePinClade}
          />
        </div>
      </div>

      <div className="w-60 shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/65 p-3 flex flex-col justify-between overflow-y-auto evo-scroll">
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

      {localExpanded && (
        <EvolutionTreeModal
          open={localExpanded}
          clades={clades}
          currentTick={currentTick}
          pinnedCladeId={pinnedCladeId}
          hoveredCladeId={hoveredCladeId}
          inspectedCladeLiveTraits={inspectedCladeLiveTraits}
          onHoverClade={onHoverClade}
          onTogglePinClade={onTogglePinClade}
          onLocateClade={onLocateClade}
          onClose={() => setLocalExpanded(false)}
        />
      )}
    </div>
  );
}
