import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AbDeltaChart } from '../components/lab/AbDeltaChart.tsx';
import { LabProtocolPanel } from '../components/lab/LabProtocolPanel.tsx';
import { EvolutionTreeModal } from '../components/sandbox/EvolutionTreeModal.tsx';
import { ExtinctionOverlay } from '../components/sandbox/ExtinctionOverlay.tsx';
import { TreeIcon } from '../components/sandbox/Icons.tsx';
import { PhylogenyTree } from '../components/sandbox/PhylogenyTree.tsx';
import { PopulationChart } from '../components/sandbox/PopulationChart.tsx';
import {
  EXPERIMENTS,
  getDefaultVariables,
  getExperimentDef,
  type ExperimentId,
} from '../lab/experiments.ts';
import { LabController, type LabUiState } from '../lab/lab-controller.ts';
import { setPendingSandboxSnapshot } from '../sandbox/sandbox-handoff.ts';

function createInitialLabState(): LabUiState {
  const def = EXPERIMENTS[0];
  const vars = getDefaultVariables(def);
  return {
    experimentId: def.id,
    isAb: def.isAb,
    isRunning: false,
    speedMultiplier: 2,
    tick: 0,
    fps: 60,
    primaryPop: 52,
    primaryHerbivores: 52,
    primaryCarnivores: 0,
    secondaryPop: 0,
    variables: vars,
    pendingVariables: vars,
    hasPendingChanges: false,
    milestones: {},
    samples: [],
    clades: [],
    secondaryClades: [],
    hoveredCladeId: null,
    pinnedCladeId: null,
    inspectedCladeLiveTraits: null,
    activeTreeGroup: 'primary',
    chambers: null,
    abSeries: [],
    abVerdict: null,
    announcement: '',
  };
}

export function LabPage() {
  const navigate = useNavigate();
  const primaryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const secondaryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<LabController | null>(null);

  const [ui, setUi] = useState<LabUiState>(createInitialLabState);
  const [chartView, setChartView] = useState<'population' | 'phylogeny'>('population');
  const [treeOpen, setTreeOpen] = useState(false);
  const treeOpenRef = useRef(false);
  treeOpenRef.current = treeOpen;
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    document.title = 'Experiment Lab — EvoLab';
    const ctrl = new LabController(setUi, 'metabolic-tradeoffs');
    controllerRef.current = ctrl;
    return () => {
      ctrl.destroy();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (
        (target instanceof HTMLInputElement && target.type !== 'range') ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      const ctrl = controllerRef.current;
      if (!ctrl) return;

      if (e.code === 'Space') {
        if (target instanceof Element && target.closest('button, a, [role="tab"]') !== null) {
          return;
        }
        e.preventDefault();
        ctrl.togglePlay();
      } else if (e.key === 't' || e.key === 'T') {
        setTreeOpen((prev) => !prev);
      } else if (!treeOpenRef.current && e.key === '.') {
        ctrl.stepOnce();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const ctrl = controllerRef.current;
    const primary = primaryCanvasRef.current;
    if (!ctrl || !primary) return;
    ctrl.mountCanvases(primary, ui.isAb ? secondaryCanvasRef.current : null);
  }, [ui.isAb]);

  const activeExperiment = getExperimentDef(ui.experimentId);

  const handleSelectExperiment = (id: ExperimentId) => {
    setChartView('population');
    controllerRef.current?.selectExperiment(id);
  };

  const handleOpenInSandbox = (target: 'primary' | 'control' | 'experimental') => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    setPendingSandboxSnapshot(ctrl.exportSnapshot(target));
    navigate('/sandbox');
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % EXPERIMENTS.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + EXPERIMENTS.length) % EXPERIMENTS.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = EXPERIMENTS.length - 1;
    }
    if (nextIdx === null) return;
    e.preventDefault();
    handleSelectExperiment(EXPERIMENTS[nextIdx].id);
    tabRefs.current[nextIdx]?.focus();
  };

  return (
    <section
      aria-label="Interactive Experiment Lab"
      className="h-full w-full flex flex-col overflow-y-auto lg:overflow-hidden"
    >
      <div role="status" aria-live="polite" className="sr-only">
        {ui.announcement}
      </div>

      {/* Top 4-experiment selector + always-accessible Evolution Tree button */}
      <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-4 py-2 flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1 overflow-x-auto evo-scroll">
          <div role="tablist" aria-label="Curated experiments" className="flex items-center gap-1.5 min-w-max">
            {EXPERIMENTS.map((exp, idx) => {
              const selected = exp.id === ui.experimentId;
              return (
                <button
                  key={exp.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => handleSelectExperiment(exp.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`evo-pressable rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                    selected
                      ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-transparent text-[var(--text-secondary)] evo-surface-btn hover:text-[var(--text-primary)]'
                  }`}
                >
                  {exp.shortTitle}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setTreeOpen(true)}
          aria-expanded={treeOpen}
          aria-label="Open Evolution Tree (shortcut T)"
          className={`evo-pressable shrink-0 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
            treeOpen
              ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] evo-surface-btn'
          }`}
        >
          <TreeIcon className="h-4 w-4 text-[var(--accent-text)]" />
          <span>Evolution Tree</span>
          <span className="evo-mono rounded bg-[var(--bg-surface)] px-1 text-[10px] text-[var(--text-secondary)]">
            {ui.clades.length}
          </span>
        </button>
      </div>

      {/* Main viewport + right guided protocol */}
      <div className="lg:flex-1 lg:min-h-0 flex flex-col lg:flex-row">
        <div className="shrink-0 lg:shrink lg:flex-1 lg:min-w-0 lg:min-h-0 flex flex-col gap-3 p-3">
          {ui.isAb ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 lg:flex-1 lg:min-h-[260px]">
              {/* Group A: Control */}
              <div className="relative h-[220px] md:h-[260px] lg:h-auto lg:min-h-[220px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-void)] overflow-hidden">
                <canvas
                  ref={primaryCanvasRef}
                  aria-label="Control group simulation arena"
                  className="block h-full w-full"
                />
                <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 px-2.5 py-1 text-[11px]">
                  <span className="font-semibold text-[var(--trophic-herbivore)]">Group A · Control</span>
                  <span className="evo-mono text-[var(--text-secondary)]">Pop {ui.primaryPop}</span>
                  <span className="evo-mono text-[var(--text-muted)]">t={ui.tick}</span>
                </div>
                {ui.tick > 0 && ui.primaryPop === 0 && (
                  <ExtinctionOverlay
                    label="Control group extinct"
                    tick={ui.tick}
                    onReset={() => controllerRef.current?.reset()}
                  />
                )}
              </div>

              {/* Group B: Experimental */}
              <div className="relative h-[220px] md:h-[260px] lg:h-auto lg:min-h-[220px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-void)] overflow-hidden">
                <canvas
                  ref={secondaryCanvasRef}
                  aria-label="Experimental group simulation arena"
                  className="block h-full w-full"
                />
                <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 px-2.5 py-1 text-[11px]">
                  <span className="font-semibold text-[var(--trophic-carnivore)]">Group B · Experimental</span>
                  <span className="evo-mono text-[var(--text-secondary)]">Pop {ui.secondaryPop}</span>
                  <span className="evo-mono text-[var(--text-muted)]">FPS {ui.fps}</span>
                </div>
                {ui.tick > 0 && ui.secondaryPop === 0 && (
                  <ExtinctionOverlay
                    label="Experimental group extinct"
                    tick={ui.tick}
                    onReset={() => controllerRef.current?.reset()}
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="relative h-[280px] sm:h-[340px] lg:h-auto lg:flex-1 lg:min-h-[260px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-void)] overflow-hidden">
              <canvas
                ref={primaryCanvasRef}
                aria-label={`${activeExperiment.title} simulation arena`}
                className="block h-full w-full"
              />
              <div className="pointer-events-none absolute top-2.5 left-2.5 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 px-3 py-1 text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  {ui.isRunning ? 'Running' : 'Paused'}
                </span>
                <span className="text-[var(--text-secondary)]">
                  Tick <strong className="evo-mono font-medium text-[var(--text-primary)]">{ui.tick}</strong>
                </span>
                <span className="text-[var(--text-secondary)]">
                  FPS <strong className="evo-mono font-medium text-[var(--text-primary)]">{ui.fps}</strong>
                </span>
                <span className="text-[var(--text-secondary)]">
                  Herb{' '}
                  <strong className="evo-mono font-medium text-[var(--trophic-herbivore)]">
                    {ui.primaryHerbivores}
                  </strong>
                </span>
                <span className="text-[var(--text-secondary)]">
                  Carn{' '}
                  <strong className="evo-mono font-medium text-[var(--trophic-carnivore)]">
                    {ui.primaryCarnivores}
                  </strong>
                </span>
              </div>

              {ui.tick > 0 && ui.primaryPop === 0 && (
                <ExtinctionOverlay
                  tick={ui.tick}
                  onReset={() => controllerRef.current?.reset()}
                />
              )}
            </div>
          )}

          {/* Bottom live analytics strip */}
          <div className="h-[214px] shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 p-3 flex flex-col">
            {ui.isAb ? (
              <AbDeltaChart series={ui.abSeries} />
            ) : ui.experimentId === 'allopatric-speciation' ? (
              <div className="flex h-full flex-col min-h-0">
                <div className="flex items-center justify-between pb-1.5">
                  <div className="flex items-center gap-1" role="group" aria-label="Experiment chart mode">
                    <button
                      type="button"
                      aria-pressed={chartView === 'population'}
                      onClick={() => setChartView('population')}
                      className={`evo-pressable rounded border px-2 py-0.5 text-[11px] font-medium ${
                        chartView === 'population'
                          ? 'border-[var(--accent-solid)]/55 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-transparent text-[var(--text-secondary)] evo-surface-btn'
                      }`}
                    >
                      Population
                    </button>
                    <button
                      type="button"
                      aria-pressed={chartView === 'phylogeny'}
                      onClick={() => setChartView('phylogeny')}
                      className={`evo-pressable rounded border px-2 py-0.5 text-[11px] font-medium ${
                        chartView === 'phylogeny'
                          ? 'border-[var(--accent-solid)]/55 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-transparent text-[var(--text-secondary)] evo-surface-btn'
                      }`}
                    >
                      Phylogeny ({ui.clades.length} clades)
                    </button>
                  </div>
                </div>
                <div className="flex-1 min-h-0">
                  {chartView === 'population' ? (
                    <PopulationChart samples={ui.samples} events={[]} />
                  ) : (
                    <PhylogenyTree
                      clades={ui.clades}
                      currentTick={ui.tick}
                      pinnedCladeId={ui.pinnedCladeId}
                      hoveredCladeId={ui.hoveredCladeId}
                      inspectedCladeLiveTraits={ui.inspectedCladeLiveTraits}
                      onHoverClade={(id) => controllerRef.current?.setHoveredClade(id)}
                      onTogglePinClade={(id) => controllerRef.current?.togglePinnedClade(id)}
                      onRequestExpand={() => setTreeOpen(true)}
                    />
                  )}
                </div>
              </div>
            ) : (
              <PopulationChart samples={ui.samples} events={[]} />
            )}
          </div>
        </div>

        <LabProtocolPanel
          experiment={activeExperiment}
          ui={ui}
          onTogglePlay={() => controllerRef.current?.togglePlay()}
          onStep={() => controllerRef.current?.stepOnce()}
          onReset={() => controllerRef.current?.reset()}
          onSetSpeed={(spd) => controllerRef.current?.setSpeed(spd)}
          onSetVariable={(id, val) => controllerRef.current?.setPendingVariable(id, val)}
          onApplyAndReset={() => controllerRef.current?.applyAndReset()}
          onOpenInSandbox={handleOpenInSandbox}
        />
      </div>

      <EvolutionTreeModal
        open={treeOpen}
        clades={ui.isAb && ui.activeTreeGroup === 'secondary' ? ui.secondaryClades : ui.clades}
        currentTick={ui.tick}
        isRunning={ui.isRunning}
        onTogglePlay={() => controllerRef.current?.togglePlay()}
        pinnedCladeId={ui.pinnedCladeId}
        hoveredCladeId={ui.hoveredCladeId}
        inspectedCladeLiveTraits={ui.inspectedCladeLiveTraits}
        onHoverClade={(id) => controllerRef.current?.setHoveredClade(id)}
        onTogglePinClade={(id) => controllerRef.current?.togglePinnedClade(id)}
        abGroup={ui.isAb ? ui.activeTreeGroup : undefined}
        onChangeAbGroup={
          ui.isAb ? (group) => controllerRef.current?.setActiveTreeGroup(group) : undefined
        }
        onClose={() => setTreeOpen(false)}
      />
    </section>
  );
}
