import { useEffect, useState } from 'react';
import type { EnvironmentState, RuntimeConfigPatch } from '../../engine/index.ts';
import type {
  SandboxHudState,
  SpeedMultiplier,
  VisualToggles,
} from '../../sandbox/sandbox-controller.ts';
import {
  CloseIcon,
  PauseIcon,
  PlayIcon,
  ResetIcon,
  StepIcon,
} from './Icons.tsx';

interface ControlDrawerProps {
  open: boolean;
  hud: SandboxHudState;
  onClose: () => void;
  onTogglePlay: () => void;
  onStep: () => void;
  onReset: (seed?: number) => void;
  onSetSpeed: (speed: SpeedMultiplier) => void;
  onSetInitialPopulation: (herbivores: number, carnivores: number) => void;
  onSetEnvironment: (patch: Partial<EnvironmentState>) => void;
  onUpdateRuntimeConfig: (patch: RuntimeConfigPatch) => void;
  onToggleFamine: () => void;
  onToggleHeatWave: () => void;
  onToggleIceAge: () => void;
  onToggleBarrierWall: () => void;
  onClearObstacles: () => void;
  onSetVisualToggle: (key: keyof VisualToggles, value: boolean) => void;
}

const SPEED_OPTIONS: readonly SpeedMultiplier[] = [0.5, 1, 2, 5, 10];

function climateLabel(temp: number): string {
  if (temp >= 0.8) return 'Hot';
  if (temp <= 0.2) return 'Frigid';
  if (temp >= 0.62) return 'Warm';
  if (temp <= 0.38) return 'Cool';
  return 'Temperate';
}

export function ControlDrawer({
  open,
  hud,
  onClose,
  onTogglePlay,
  onStep,
  onReset,
  onSetSpeed,
  onSetInitialPopulation,
  onSetEnvironment,
  onUpdateRuntimeConfig,
  onToggleFamine,
  onToggleHeatWave,
  onToggleIceAge,
  onToggleBarrierWall,
  onClearObstacles,
  onSetVisualToggle,
}: ControlDrawerProps) {
  const [seedInput, setSeedInput] = useState(String(hud.seed));

  useEffect(() => {
    setSeedInput(String(hud.seed));
  }, [hud.seed]);

  const parsedSeed = Number.parseInt(seedInput, 10);
  const validSeed = Number.isFinite(parsedSeed) && parsedSeed >= 0 ? parsedSeed : hud.seed;

  const isFamine = hud.environment.foodRegenMultiplier < 0.5;
  const isHeatWave = hud.environment.temperature >= 0.85;
  const isIceAge = hud.environment.temperature <= 0.15;

  return (
    <aside
      id="sandbox-control-drawer"
      aria-label="Simulation controls"
      inert={!open ? true : undefined}
      className={`evo-drawer evo-scroll overscroll-contain fixed top-12 right-0 bottom-0 z-30 w-80 max-w-[92vw] overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]/97 p-4 shadow-2xl ${
        open ? 'translate-x-0' : 'translate-x-full'
      }`}
    >
      <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
        <h1 className="text-sm font-semibold text-[var(--text-primary)]">
          Simulation Controls
        </h1>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close controls drawer"
          className="evo-pressable evo-surface-btn rounded-md border border-[var(--border-subtle)] p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 space-y-5">
        {/* Simulation Controls */}
        <section aria-labelledby="section-sim">
          <h2 id="section-sim" className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
            Simulation
          </h2>

          <div className="mt-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              className="evo-pressable flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-3 py-2 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
            >
              {hud.isRunning ? <PauseIcon className="h-4 w-4" /> : <PlayIcon className="h-4 w-4" />}
              <span>{hud.isRunning ? 'Pause' : 'Play'}</span>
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
              onClick={() => {
                setSeedInput(String(validSeed));
                onReset(validSeed);
              }}
              aria-label="Reset simulation"
              className="evo-pressable evo-surface-btn inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)]"
            >
              <ResetIcon className="h-4 w-4" />
              <span>Reset</span>
            </button>
          </div>

          <div className="mt-3">
            <span className="text-xs text-[var(--text-secondary)]">Speed</span>
            <div role="group" aria-label="Simulation speed" className="mt-1.5 grid grid-cols-5 gap-1">
              {SPEED_OPTIONS.map((spd) => {
                const active = hud.speedMultiplier === spd;
                return (
                  <button
                    key={spd}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSetSpeed(spd)}
                    className={`evo-pressable evo-mono rounded-md border py-1.5 text-xs font-medium ${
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

          <form
            className="mt-3 flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              setSeedInput(String(validSeed));
              onReset(validSeed);
            }}
          >
            <div className="flex-1">
              <label htmlFor="sim-seed-input" className="block text-xs text-[var(--text-secondary)]">
                Seed
              </label>
              <input
                id="sim-seed-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value.replace(/\D/g, ''))}
                className="evo-mono mt-1 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-base sm:text-xs text-[var(--text-primary)]"
              />
            </div>
            <button
              type="submit"
              className="evo-pressable evo-surface-btn rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
            >
              Seed &amp; Reset
            </button>
          </form>
        </section>

        {/* Genetics & Initial Population */}
        <section aria-labelledby="section-genetics" className="border-t border-[var(--border-subtle)] pt-4">
          <h2 id="section-genetics" className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
            Mutation &amp; Genetics
          </h2>

          <div className="mt-2.5 space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="mut-rate-slider" className="text-[var(--text-secondary)]">
                  Mutation Rate
                </label>
                <span className="evo-mono text-[var(--text-primary)]">
                  {hud.environment.mutationRateMultiplier.toFixed(2)}×
                </span>
              </div>
              <input
                id="mut-rate-slider"
                type="range"
                min={0.25}
                max={4}
                step={0.05}
                value={hud.environment.mutationRateMultiplier}
                onChange={(e) =>
                  onSetEnvironment({ mutationRateMultiplier: Number.parseFloat(e.target.value) })
                }
                className="evo-slider mt-1.5"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="mut-str-slider" className="text-[var(--text-secondary)]">
                  Mutation Strength
                </label>
                <span className="evo-mono text-[var(--text-primary)]">
                  {hud.environment.mutationStrengthMultiplier.toFixed(2)}×
                </span>
              </div>
              <input
                id="mut-str-slider"
                type="range"
                min={0.25}
                max={4}
                step={0.05}
                value={hud.environment.mutationStrengthMultiplier}
                onChange={(e) =>
                  onSetEnvironment({
                    mutationStrengthMultiplier: Number.parseFloat(e.target.value),
                  })
                }
                className="evo-slider mt-1.5"
              />
            </div>

            <div>
              <span className="text-xs text-[var(--text-secondary)]">Reproduction</span>
              <div role="group" aria-label="Reproduction mode" className="mt-1.5 grid grid-cols-2 gap-1">
                {(['asexual', 'sexual'] as const).map((mode) => {
                  const active = hud.reproductionMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateRuntimeConfig({ reproductionMode: mode })}
                      className={`evo-pressable rounded-md border py-1 text-xs font-medium capitalize ${
                        active
                          ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] evo-surface-btn'
                      }`}
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="diet-mut-slider" className="text-[var(--text-secondary)]">
                  Diet Mutation Chance
                </label>
                <span className="evo-mono text-[var(--text-primary)]">
                  {(hud.dietMutationChance * 100).toFixed(1)}%
                </span>
              </div>
              <input
                id="diet-mut-slider"
                type="range"
                min={0}
                max={0.1}
                step={0.005}
                value={hud.dietMutationChance}
                onChange={(e) =>
                  onUpdateRuntimeConfig({
                    dietMutationChance: Number.parseFloat(e.target.value),
                  })
                }
                className="evo-slider mt-1.5"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="speciation-thresh-slider" className="text-[var(--text-secondary)]">
                  Speciation Threshold
                </label>
                <span className="evo-mono text-[var(--text-primary)]">
                  {hud.speciationThreshold.toFixed(2)}
                </span>
              </div>
              <input
                id="speciation-thresh-slider"
                type="range"
                min={0.12}
                max={0.5}
                step={0.02}
                value={hud.speciationThreshold}
                onChange={(e) =>
                  onUpdateRuntimeConfig({
                    speciationThreshold: Number.parseFloat(e.target.value),
                  })
                }
                className="evo-slider mt-1.5"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="init-herb-slider" className="text-[var(--text-secondary)]">
                  Initial Herbivores
                </label>
                <span className="evo-mono text-[var(--text-primary)]">{hud.initialHerbivores}</span>
              </div>
              <input
                id="init-herb-slider"
                type="range"
                min={0}
                max={200}
                step={2}
                value={hud.initialHerbivores}
                onChange={(e) =>
                  onSetInitialPopulation(Number.parseInt(e.target.value, 10), hud.initialCarnivores)
                }
                className="evo-slider mt-1.5"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="init-carn-slider" className="text-[var(--text-secondary)]">
                  Initial Carnivores
                </label>
                <span className="evo-mono text-[var(--text-primary)]">{hud.initialCarnivores}</span>
              </div>
              <input
                id="init-carn-slider"
                type="range"
                min={0}
                max={80}
                step={1}
                value={hud.initialCarnivores}
                onChange={(e) =>
                  onSetInitialPopulation(hud.initialHerbivores, Number.parseInt(e.target.value, 10))
                }
                className="evo-slider mt-1.5"
              />
            </div>

            {hud.hasPendingResetConfig && (
              <button
                type="button"
                onClick={() => onReset(validSeed)}
                className="evo-pressable evo-surface-btn w-full rounded-md border border-[var(--accent-solid)]/45 bg-[var(--accent-soft)] py-1.5 text-xs font-medium text-[var(--accent-text)]"
              >
                Apply Population &amp; Reset
              </button>
            )}
          </div>
        </section>

        {/* Environment & Disasters */}
        <section aria-labelledby="section-env" className="border-t border-[var(--border-subtle)] pt-4">
          <h2 id="section-env" className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
            Environment &amp; Disasters
          </h2>

          <div className="mt-2.5 space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="food-abundance-slider" className="text-[var(--text-secondary)]">
                  Food Abundance
                </label>
                <span className="evo-mono text-[var(--text-primary)]">
                  {hud.environment.foodRegenMultiplier.toFixed(2)}×
                </span>
              </div>
              <input
                id="food-abundance-slider"
                type="range"
                min={0}
                max={3}
                step={0.05}
                value={hud.environment.foodRegenMultiplier}
                onChange={(e) =>
                  onSetEnvironment({ foodRegenMultiplier: Number.parseFloat(e.target.value) })
                }
                className="evo-slider mt-1.5"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="climate-temp-slider" className="text-[var(--text-secondary)]">
                  Climate Temperature
                </label>
                <span className="evo-mono text-[var(--text-primary)]">
                  {climateLabel(hud.environment.temperature)} ({hud.environment.temperature.toFixed(2)})
                </span>
              </div>
              <input
                id="climate-temp-slider"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={hud.environment.temperature}
                onChange={(e) =>
                  onSetEnvironment({ temperature: Number.parseFloat(e.target.value) })
                }
                className="evo-slider mt-1.5"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="climate-grad-slider" className="text-[var(--text-secondary)]">
                  Climate Gradient (W ↔ E)
                </label>
                <span className="evo-mono text-[var(--text-primary)]">
                  {hud.environment.temperatureGradient >= 0 ? '+' : ''}
                  {hud.environment.temperatureGradient.toFixed(2)}
                </span>
              </div>
              <input
                id="climate-grad-slider"
                type="range"
                min={-0.5}
                max={0.5}
                step={0.05}
                value={hud.environment.temperatureGradient}
                onChange={(e) =>
                  onSetEnvironment({ temperatureGradient: Number.parseFloat(e.target.value) })
                }
                className="evo-slider mt-1.5"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="food-grad-slider" className="text-[var(--text-secondary)]">
                  Food Gradient (W ↔ E)
                </label>
                <span className="evo-mono text-[var(--text-primary)]">
                  {hud.environment.foodGradient >= 0 ? '+' : ''}
                  {hud.environment.foodGradient.toFixed(2)}
                </span>
              </div>
              <input
                id="food-grad-slider"
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={hud.environment.foodGradient}
                onChange={(e) =>
                  onSetEnvironment({ foodGradient: Number.parseFloat(e.target.value) })
                }
                className="evo-slider mt-1.5"
              />
            </div>

            <div className="grid grid-cols-3 gap-1.5 pt-0.5">
              <button
                type="button"
                aria-pressed={hud.environment.senescenceEnabled}
                onClick={() =>
                  onSetEnvironment({ senescenceEnabled: !hud.environment.senescenceEnabled })
                }
                className={`evo-pressable rounded-md border px-2 py-1 text-[11px] font-medium ${
                  hud.environment.senescenceEnabled
                    ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] evo-surface-btn'
                }`}
              >
                Aging
              </button>
              <button
                type="button"
                aria-pressed={hud.environment.carrionEnabled}
                onClick={() =>
                  onSetEnvironment({ carrionEnabled: !hud.environment.carrionEnabled })
                }
                className={`evo-pressable rounded-md border px-2 py-1 text-[11px] font-medium ${
                  hud.environment.carrionEnabled
                    ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] evo-surface-btn'
                }`}
              >
                Carrion
              </button>
              <button
                type="button"
                aria-pressed={hud.allowCarnivoreCannibalism}
                onClick={() =>
                  onUpdateRuntimeConfig({
                    allowCarnivoreCannibalism: !hud.allowCarnivoreCannibalism,
                  })
                }
                className={`evo-pressable rounded-md border px-2 py-1 text-[11px] font-medium ${
                  hud.allowCarnivoreCannibalism
                    ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] evo-surface-btn'
                }`}
              >
                Cannibal
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                aria-pressed={isFamine}
                onClick={onToggleFamine}
                className={`evo-pressable rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                  isFamine
                    ? 'border-[var(--status-famine)]/65 bg-[var(--status-famine)]/15 text-[var(--status-famine)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] evo-surface-btn'
                }`}
              >
                Trigger Famine
              </button>

              <button
                type="button"
                aria-pressed={isHeatWave}
                onClick={onToggleHeatWave}
                className={`evo-pressable rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                  isHeatWave
                    ? 'border-[var(--status-heat)]/65 bg-[var(--status-heat)]/15 text-[var(--status-heat)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] evo-surface-btn'
                }`}
              >
                Heat Wave
              </button>

              <button
                type="button"
                aria-pressed={isIceAge}
                onClick={onToggleIceAge}
                className={`evo-pressable rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                  isIceAge
                    ? 'border-[var(--status-cold)]/65 bg-[var(--status-cold)]/15 text-[var(--status-cold)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] evo-surface-btn'
                }`}
              >
                Ice Age
              </button>

              <button
                type="button"
                aria-pressed={hud.hasBarrierWall}
                onClick={onToggleBarrierWall}
                className={`evo-pressable rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                  hud.hasBarrierWall
                    ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] evo-surface-btn'
                }`}
              >
                Barrier Wall
              </button>
            </div>

            {hud.obstacleCount > 0 && (
              <button
                type="button"
                onClick={onClearObstacles}
                className="evo-pressable evo-surface-btn w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Clear All Walls ({hud.obstacleCount})
              </button>
            )}
          </div>
        </section>

        {/* Visual Overlays */}
        <section aria-labelledby="section-visuals" className="border-t border-[var(--border-subtle)] pt-4 pb-2">
          <h2 id="section-visuals" className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
            Visual Overlays
          </h2>

          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            {(
              [
                ['visionCones', 'Vision Cones'],
                ['energyBars', 'Energy Bars'],
                ['neuralFocus', 'Neural Focus'],
                ['trails', 'Motion Trails'],
              ] as const
            ).map(([key, label]) => {
              const active = hud.visualToggles[key];
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSetVisualToggle(key, !active)}
                  className={`evo-pressable rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                    active
                      ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] evo-surface-btn'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
}
