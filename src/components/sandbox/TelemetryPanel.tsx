import { useRef, useState } from 'react';
import type { AnalyticsState } from '../../sandbox/sandbox-controller.ts';
import { CloseIcon, DownloadIcon } from './Icons.tsx';
import { PhylogenyTree } from './PhylogenyTree.tsx';
import { PopulationChart } from './PopulationChart.tsx';
import { TraitHistograms } from './TraitHistograms.tsx';

type TelemetryTab = 'population' | 'traits' | 'phylogeny';

interface TelemetryPanelProps {
  open: boolean;
  drawerOpen: boolean;
  analytics: AnalyticsState;
  onClose: () => void;
  onHoverClade: (id: number | null) => void;
  onTogglePinClade: (id: number | null) => void;
  onLocateClade?: (id: number) => void;
  onOpenTreeModal?: () => void;
  onExportCsv: () => void;
  onExportJson: () => void;
}

const TABS: ReadonlyArray<{ id: TelemetryTab; label: string }> = [
  { id: 'population', label: 'Population' },
  { id: 'traits', label: 'Traits' },
  { id: 'phylogeny', label: 'Phylogeny' },
];

export function TelemetryPanel({
  open,
  drawerOpen,
  analytics,
  onClose,
  onHoverClade,
  onTogglePinClade,
  onLocateClade,
  onOpenTreeModal,
  onExportCsv,
  onExportJson,
}: TelemetryPanelProps) {
  const [activeTab, setActiveTab] = useState<TelemetryTab>('population');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const latestSample =
    analytics.samples.length > 0 ? analytics.samples[analytics.samples.length - 1] : null;

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % TABS.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + TABS.length) % TABS.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = TABS.length - 1;
    }
    if (nextIdx === null) return;
    e.preventDefault();
    setActiveTab(TABS[nextIdx].id);
    tabRefs.current[nextIdx]?.focus();
  };

  return (
    <section
      id="sandbox-telemetry-panel"
      aria-label="Scientific telemetry and analytics"
      inert={!open ? true : undefined}
      className={`evo-drawer fixed bottom-0 left-0 right-0 z-25 h-[296px] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/97 px-4 py-2.5 shadow-2xl flex flex-col ${
        drawerOpen ? 'sm:right-80' : 'right-0'
      } ${open ? 'translate-y-0' : 'translate-y-full'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-3">
          <div role="tablist" aria-label="Telemetry views" className="flex items-center gap-1">
            {TABS.map(({ id, label }, idx) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`evo-pressable rounded-md border px-2.5 py-1 text-xs font-medium ${
                    selected
                      ? 'border-[var(--accent-solid)]/55 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-transparent text-[var(--text-secondary)] evo-surface-btn hover:text-[var(--text-primary)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {analytics.pinnedCladeId !== null && (
            <button
              type="button"
              onClick={() => onTogglePinClade(null)}
              className="evo-pressable rounded-md border border-[var(--accent-solid)]/45 bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-text)]"
            >
              Clade #{analytics.pinnedCladeId} Spotlight ×
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onExportCsv}
            className="evo-pressable evo-surface-btn inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <DownloadIcon className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={onExportJson}
            className="evo-pressable evo-surface-btn inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <DownloadIcon className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close telemetry panel"
            className="evo-pressable evo-surface-btn rounded-md border border-[var(--border-subtle)] p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div role="tabpanel" className="mt-2.5 flex-1 min-h-0 overflow-hidden">
        {activeTab === 'population' && (
          <PopulationChart samples={analytics.samples} events={analytics.events} />
        )}
        {activeTab === 'traits' && (
          <TraitHistograms latest={latestSample} baseline={analytics.baseline} />
        )}
        {activeTab === 'phylogeny' && (
          <PhylogenyTree
            clades={analytics.clades}
            currentTick={analytics.currentTick}
            pinnedCladeId={analytics.pinnedCladeId}
            hoveredCladeId={analytics.hoveredCladeId}
            inspectedCladeLiveTraits={analytics.inspectedCladeLiveTraits}
            onHoverClade={onHoverClade}
            onTogglePinClade={onTogglePinClade}
            onLocateClade={onLocateClade}
            onRequestExpand={onOpenTreeModal}
          />
        )}
      </div>
    </section>
  );
}
