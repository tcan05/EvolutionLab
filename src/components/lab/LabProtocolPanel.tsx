import type { ExperimentDefinition } from '../../lab/experiments.ts';
import type { LabSpeed, LabUiState } from '../../lab/lab-controller.ts';
import { PauseIcon, PlayIcon, ResetIcon, StepIcon } from '../sandbox/Icons.tsx';

interface LabProtocolPanelProps {
  experiment: ExperimentDefinition;
  ui: LabUiState;
  onTogglePlay: () => void;
  onStep: () => void;
  onReset: () => void;
  onSetSpeed: (speed: LabSpeed) => void;
  onSetVariable: (id: string, value: number | string) => void;
  onApplyAndReset: () => void;
  onOpenInSandbox: (target: 'primary' | 'control' | 'experimental') => void;
}

const SPEEDS: readonly LabSpeed[] = [1, 2, 5, 10];

export function LabProtocolPanel({
  experiment,
  ui,
  onTogglePlay,
  onStep,
  onReset,
  onSetSpeed,
  onSetVariable,
  onApplyAndReset,
  onOpenInSandbox,
}: LabProtocolPanelProps) {
  return (
    <aside
      aria-label="Experiment protocol and controls"
      className="evo-scroll w-full shrink-0 lg:w-[340px] lg:shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:overflow-y-auto space-y-4"
    >
      <div>
        <h1 className="text-sm font-semibold text-[var(--text-primary)]">{experiment.title}</h1>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          <strong className="font-medium text-[var(--text-primary)]">Hypothesis:</strong>{' '}
          {experiment.hypothesis}
        </p>
      </div>

      {/* Execution controls */}
      <div className="border-t border-[var(--border-subtle)] pt-3.5 space-y-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            className="evo-pressable flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-3 py-2 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
          >
            {ui.isRunning ? <PauseIcon className="h-4 w-4" /> : <PlayIcon className="h-4 w-4" />}
            <span>{ui.isRunning ? 'Pause' : 'Run Experiment'}</span>
          </button>

          <button
            type="button"
            onClick={onStep}
            aria-label="Step one tick"
            className="evo-pressable evo-surface-btn inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)]"
          >
            <StepIcon className="h-4 w-4" />
            <span>Step</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            aria-label="Reset experiment"
            className="evo-pressable evo-surface-btn inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)]"
          >
            <ResetIcon className="h-4 w-4" />
            <span>Reset</span>
          </button>
        </div>

        <div role="group" aria-label="Experiment speed" className="grid grid-cols-4 gap-1">
          {SPEEDS.map((spd) => {
            const active = ui.speedMultiplier === spd;
            return (
              <button
                key={spd}
                type="button"
                aria-pressed={active}
                onClick={() => onSetSpeed(spd)}
                className={`evo-pressable evo-mono rounded-md border py-1 text-xs font-medium ${
                  active
                    ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] evo-surface-btn'
                }`}
              >
                {spd}×
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Observations & Milestones */}
      <section aria-labelledby="lab-milestones-heading" className="border-t border-[var(--border-subtle)] pt-3.5">
        <h2
          id="lab-milestones-heading"
          className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]"
        >
          Live Observations
        </h2>

        <ul className="mt-2 space-y-2">
          {experiment.milestones.map((m) => {
            const hitTick = ui.milestones[m.id];
            const achieved = hitTick !== undefined;
            return (
              <li
                key={m.id}
                className="flex items-start justify-between gap-2 text-xs leading-snug"
              >
                <span className="flex items-start gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] ${
                      achieved
                        ? 'border-[var(--trophic-herbivore)] bg-[var(--trophic-herbivore)]/20 text-[var(--trophic-herbivore)]'
                        : 'border-[var(--border-subtle)] text-transparent'
                    }`}
                  >
                    ✓
                  </span>
                  <span className={achieved ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}>
                    {m.label}
                  </span>
                </span>
                {achieved && (
                  <span className="evo-mono shrink-0 text-[10px] text-[var(--trophic-herbivore)]">
                    t={hitTick}
                  </span>
                )}
              </li>
            );
          })}
        </ul>

        {ui.chambers && (
          <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/65 p-2.5 text-[11px]">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="font-medium text-[var(--status-heat)]">West (Hot / Scarce)</div>
                <div className="mt-0.5 evo-mono text-[var(--text-secondary)]">
                  Pop {ui.chambers.westCount} · Size {ui.chambers.westMeanSize.toFixed(1)}
                </div>
              </div>
              <div>
                <div className="font-medium text-[var(--status-cold)]">East (Cool / Rich)</div>
                <div className="mt-0.5 evo-mono text-[var(--text-secondary)]">
                  Pop {ui.chambers.eastCount} · Size {ui.chambers.eastMeanSize.toFixed(1)}
                </div>
              </div>
            </div>
          </div>
        )}

        {ui.abVerdict && (
          <div className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-void)]/65 p-2.5 text-xs">
            <div className="font-medium text-[var(--text-primary)]">{ui.abVerdict.headline}</div>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              {ui.abVerdict.summary}
            </p>
          </div>
        )}
      </section>

      {/* Try Modifying */}
      <section aria-labelledby="lab-modify-heading" className="border-t border-[var(--border-subtle)] pt-3.5">
        <h2
          id="lab-modify-heading"
          className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]"
        >
          Try Modifying
        </h2>
        <p className="mt-1 text-[11px] text-[var(--text-muted)]">{experiment.promptHint}</p>

        <div className="mt-2.5 space-y-3">
          {experiment.variables.map((v) => {
            const current = ui.pendingVariables[v.id] ?? v.defaultValue;
            if (v.kind === 'choice') {
              return (
                <div key={v.id}>
                  <span className="block text-xs text-[var(--text-secondary)]">{v.label}</span>
                  <div className="mt-1.5 grid grid-cols-1 gap-1.5">
                    {v.options.map((opt) => {
                      const active = current === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onSetVariable(v.id, opt.value)}
                          className={`evo-pressable rounded-md border px-2.5 py-1.5 text-left text-xs font-medium ${
                            active
                              ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] evo-surface-btn'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            }

            const numVal = typeof current === 'number' ? current : v.defaultValue;
            return (
              <div key={v.id}>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor={`lab-var-${v.id}`} className="text-[var(--text-secondary)]">
                    {v.label}
                  </label>
                  <span className="evo-mono text-[var(--text-primary)]">{v.format(numVal)}</span>
                </div>
                <input
                  id={`lab-var-${v.id}`}
                  type="range"
                  min={v.min}
                  max={v.max}
                  step={v.step}
                  value={numVal}
                  onChange={(e) => onSetVariable(v.id, Number.parseFloat(e.target.value))}
                  className="evo-slider mt-1.5"
                />
              </div>
            );
          })}

          {ui.hasPendingChanges && (
            <button
              type="button"
              onClick={onApplyAndReset}
              className="evo-pressable evo-surface-btn w-full rounded-md border border-[var(--accent-solid)]/55 bg-[var(--accent-soft)] py-1.5 text-xs font-medium text-[var(--accent-text)]"
            >
              Apply &amp; Rerun Experiment
            </button>
          )}
        </div>
      </section>

      {/* Open in Full Sandbox */}
      <div className="border-t border-[var(--border-subtle)] pt-3.5">
        {experiment.isAb ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onOpenInSandbox('control')}
              className="evo-pressable evo-surface-btn rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)]"
            >
              Open Control
            </button>
            <button
              type="button"
              onClick={() => onOpenInSandbox('experimental')}
              className="evo-pressable evo-surface-btn rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)]"
            >
              Open Experimental
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onOpenInSandbox('primary')}
            className="evo-pressable evo-surface-btn w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]"
          >
            Open in Full Sandbox
          </button>
        )}
      </div>
    </aside>
  );
}
