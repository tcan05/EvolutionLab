import type { SandboxHudState } from '../../sandbox/sandbox-controller.ts';
import { ChartIcon, FitIcon, SlidersIcon, ZoomInIcon, ZoomOutIcon } from './Icons.tsx';

interface HudOverlayProps {
  hud: SandboxHudState;
  drawerOpen: boolean;
  analyticsOpen: boolean;
  onToggleDrawer: () => void;
  onToggleAnalytics: () => void;
  onClearPinnedClade: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetCamera: () => void;
}

export function HudOverlay({
  hud,
  drawerOpen,
  analyticsOpen,
  onToggleDrawer,
  onToggleAnalytics,
  onClearPinnedClade,
  onZoomIn,
  onZoomOut,
  onResetCamera,
}: HudOverlayProps) {
  const isFamine = hud.environment.foodRegenMultiplier < 0.5;
  const isHeatWave = hud.environment.temperature >= 0.85;
  const isIceAge = hud.environment.temperature <= 0.15;

  return (
    <>
      {/* Top-left scientific telemetry readout */}
      <div
        className={`pointer-events-none fixed top-15 left-3 z-20 flex flex-wrap items-center gap-2 max-w-[calc(100vw-214px)] ${
          drawerOpen ? 'sm:max-w-[calc(100vw-680px)]' : 'sm:max-w-[calc(100vw-370px)]'
        }`}
      >
        <div
          className="pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 px-3 py-1.5 text-xs shadow-lg"
          aria-label="Live simulation telemetry"
        >
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                hud.isRunning
                  ? 'bg-[var(--trophic-herbivore)]'
                  : 'bg-[var(--text-muted)]'
              }`}
            />
            <span className="font-medium text-[var(--text-primary)]">
              {hud.isRunning ? 'Live' : 'Paused'}
            </span>
          </span>

          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span>Tick</span>
            <span className="evo-mono min-w-[5.5ch] text-right font-medium text-[var(--text-primary)]">
              {hud.tick}
            </span>
          </span>

          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span>FPS</span>
            <span className="evo-mono min-w-[3ch] text-right font-medium text-[var(--text-primary)]">
              {hud.fps}
            </span>
          </span>

          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full bg-[var(--trophic-herbivore)]"
            />
            <span>Herbivores</span>
            <span className="evo-mono min-w-[3.5ch] text-right font-medium text-[var(--text-primary)]">
              {hud.herbivoreCount}
            </span>
          </span>

          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rotate-45 rounded-[2px] bg-[var(--trophic-carnivore)]"
            />
            <span>Carnivores</span>
            <span className="evo-mono min-w-[3ch] text-right font-medium text-[var(--text-primary)]">
              {hud.carnivoreCount}
            </span>
          </span>

          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-[var(--trophic-food)]"
            />
            <span>Food</span>
            <span className="evo-mono min-w-[3.5ch] text-right font-medium text-[var(--text-primary)]">
              {hud.foodCount}
            </span>
          </span>
        </div>

        {(isFamine || isHeatWave || isIceAge || hud.hasBarrierWall || hud.pinnedCladeId !== null) && (
          <div className="pointer-events-auto flex items-center gap-1.5">
            {isFamine && (
              <span className="rounded-md border border-[var(--status-famine)]/45 bg-[var(--bg-surface)]/92 px-2 py-1 text-xs font-medium text-[var(--status-famine)]">
                Famine
              </span>
            )}
            {isHeatWave && (
              <span className="rounded-md border border-[var(--status-heat)]/45 bg-[var(--bg-surface)]/92 px-2 py-1 text-xs font-medium text-[var(--status-heat)]">
                Heat Wave
              </span>
            )}
            {isIceAge && (
              <span className="rounded-md border border-[var(--status-cold)]/45 bg-[var(--bg-surface)]/92 px-2 py-1 text-xs font-medium text-[var(--status-cold)]">
                Ice Age
              </span>
            )}
            {hud.hasBarrierWall && (
              <span className="rounded-md border border-[var(--accent-solid)]/45 bg-[var(--bg-surface)]/92 px-2 py-1 text-xs font-medium text-[var(--accent-text)]">
                Barrier
              </span>
            )}
            {hud.pinnedCladeId !== null && (
              <button
                type="button"
                onClick={onClearPinnedClade}
                className="evo-pressable rounded-md border border-[var(--accent-solid)]/55 bg-[var(--accent-soft)] px-2 py-1 text-xs font-medium text-[var(--accent-text)]"
              >
                Clade #{hud.pinnedCladeId} ×
              </button>
            )}
          </div>
        )}
      </div>

      {/* Top-right camera controls & drawer toggles */}
      <div
        className={`fixed top-15 right-3 z-20 flex items-center gap-1.5 evo-drawer ${
          drawerOpen ? 'sm:-translate-x-80' : 'translate-x-0'
        }`}
      >
        <div className="hidden sm:flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 p-0.5 shadow-lg">
          <button
            type="button"
            onClick={onZoomOut}
            aria-label="Zoom out"
            className="evo-pressable evo-surface-btn rounded-md p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ZoomOutIcon className="h-4 w-4" />
          </button>
          <span className="evo-mono min-w-[5ch] px-1 text-center text-xs text-[var(--text-secondary)]">
            {hud.zoomPercent}%
          </span>
          <button
            type="button"
            onClick={onZoomIn}
            aria-label="Zoom in"
            className="evo-pressable evo-surface-btn rounded-md p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ZoomInIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onResetCamera}
            aria-label="Fit arena to view"
            className="evo-pressable evo-surface-btn rounded-md p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <FitIcon className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleAnalytics}
          aria-expanded={analyticsOpen}
          aria-controls="sandbox-telemetry-panel"
          className={`evo-pressable inline-flex items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-1.5 text-xs font-medium shadow-lg ${
            analyticsOpen
              ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 text-[var(--text-primary)] evo-surface-btn'
          }`}
        >
          <ChartIcon className="h-4 w-4 text-[var(--accent-text)]" />
          <span>Analytics</span>
        </button>

        <button
          type="button"
          onClick={onToggleDrawer}
          aria-expanded={drawerOpen}
          aria-controls="sandbox-control-drawer"
          className="evo-pressable evo-surface-btn inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-lg"
        >
          <SlidersIcon className="h-4 w-4 text-[var(--accent-text)]" />
          <span>{drawerOpen ? 'Hide' : 'Controls'}</span>
        </button>
      </div>
    </>
  );
}
