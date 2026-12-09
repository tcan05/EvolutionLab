import { useEffect, useRef, useState } from 'react';
import { ControlDrawer } from '../components/sandbox/ControlDrawer.tsx';
import { CreatureInspector } from '../components/sandbox/CreatureInspector.tsx';
import { ExtinctionOverlay } from '../components/sandbox/ExtinctionOverlay.tsx';
import { HudOverlay } from '../components/sandbox/HudOverlay.tsx';
import { TelemetryPanel } from '../components/sandbox/TelemetryPanel.tsx';
import { ToolStrip } from '../components/sandbox/ToolStrip.tsx';
import {
  SandboxController,
  type AnalyticsState,
  type CanvasTool,
  type SandboxHudState,
} from '../sandbox/sandbox-controller.ts';
import {
  clearPendingSandboxSnapshot,
  peekPendingSandboxSnapshot,
} from '../sandbox/sandbox-handoff.ts';

const INITIAL_HUD: SandboxHudState = {
  tick: 0,
  fps: 60,
  isRunning: true,
  speedMultiplier: 1,
  seed: 42,
  herbivoreCount: 40,
  carnivoreCount: 8,
  foodCount: 180,
  activeClades: 0,
  meanGeneration: 0,
  environment: {
    temperature: 0.5,
    foodRegenMultiplier: 1,
    mutationRateMultiplier: 1,
    mutationStrengthMultiplier: 1,
    temperatureGradient: 0,
    foodGradient: 0,
  },
  visualToggles: {
    visionCones: false,
    energyBars: false,
    neuralFocus: false,
    trails: true,
  },
  activeTool: 'inspect',
  hasBarrierWall: false,
  obstacleCount: 0,
  zoomPercent: 100,
  selectedAgent: null,
  watchedBrain: null,
  pinnedCladeId: null,
  followSelected: false,
  initialHerbivores: 40,
  initialCarnivores: 8,
  hasPendingResetConfig: false,
  announcement: '',
};

const INITIAL_ANALYTICS: AnalyticsState = {
  samples: [],
  baseline: null,
  clades: [],
  events: [],
  currentTick: 0,
  pinnedCladeId: null,
  hoveredCladeId: null,
  inspectedCladeLiveTraits: null,
};

const TOOL_SHORTCUTS: Record<string, CanvasTool> = {
  '1': 'inspect',
  '2': 'drop-food',
  '3': 'paint-barrier',
  '4': 'erase-barrier',
};

export function SandboxPage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<SandboxController | null>(null);
  const [hud, setHud] = useState<SandboxHudState>(INITIAL_HUD);
  const [analytics, setAnalytics] = useState<AnalyticsState>(INITIAL_ANALYTICS);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );
  const [analyticsOpen, setAnalyticsOpen] = useState(false);

  useEffect(() => {
    document.title = 'Sandbox — EvoLab';
    const canvas = canvasRef.current;
    if (!canvas) return;

    const controller = new SandboxController(canvas, setHud);
    controllerRef.current = controller;
    controller.setAnalyticsSubscriber(setAnalytics);
    controller.mount();

    let clearTimer: ReturnType<typeof setTimeout> | undefined;
    const pending = peekPendingSandboxSnapshot();
    if (pending) {
      controller.importSnapshot(pending);
      clearTimer = setTimeout(() => {
        clearPendingSandboxSnapshot(pending);
      }, 0);
    }

    return () => {
      if (clearTimer !== undefined) {
        clearTimeout(clearTimer);
      }
      controller.setAnalyticsSubscriber(null);
      controller.destroy();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.setAnalyticsOpen(analyticsOpen);
  }, [analyticsOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      const ctrl = controllerRef.current;
      if (!ctrl) return;

      if (e.code === 'Space') {
        e.preventDefault();
        ctrl.togglePlay();
      } else if (e.key === '.') {
        ctrl.stepOnce();
      } else if (e.key === ']') {
        setDrawerOpen((prev) => !prev);
      } else if (e.key === 'a' || e.key === 'A') {
        setAnalyticsOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        ctrl.setTool('inspect');
        ctrl.selectAgent(null);
      } else if (TOOL_SHORTCUTS[e.key]) {
        ctrl.setTool(TOOL_SHORTCUTS[e.key]);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const cursorClass =
    hud.activeTool === 'inspect'
      ? 'cursor-grab active:cursor-grabbing'
      : hud.activeTool === 'erase-barrier'
        ? 'cursor-pointer'
        : 'cursor-crosshair';

  return (
    <section aria-label="Real-Time Simulation Sandbox" className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        aria-label="EvoLab evolutionary simulation arena"
        className={`block h-full w-full select-none touch-none ${cursorClass}`}
      />

      <div role="status" aria-live="polite" className="sr-only">
        {hud.announcement}
      </div>

      <HudOverlay
        hud={hud}
        drawerOpen={drawerOpen}
        analyticsOpen={analyticsOpen}
        onToggleDrawer={() => setDrawerOpen((prev) => !prev)}
        onToggleAnalytics={() => setAnalyticsOpen((prev) => !prev)}
        onClearPinnedClade={() => controllerRef.current?.togglePinnedClade(null)}
        onZoomIn={() => controllerRef.current?.zoomBy(1.25)}
        onZoomOut={() => controllerRef.current?.zoomBy(0.8)}
        onResetCamera={() => controllerRef.current?.resetCamera()}
      />

      {hud.tick > 0 && hud.herbivoreCount + hud.carnivoreCount === 0 && (
        <ExtinctionOverlay
          tick={hud.tick}
          onReset={() => controllerRef.current?.reset()}
        />
      )}

      {hud.selectedAgent && (
        <CreatureInspector
          agent={hud.selectedAgent}
          brain={hud.watchedBrain}
          followSelected={hud.followSelected}
          analyticsOpen={analyticsOpen}
          onToggleFollow={() => controllerRef.current?.toggleFollowSelected()}
          onClose={() => controllerRef.current?.selectAgent(null)}
        />
      )}

      <ToolStrip
        activeTool={hud.activeTool}
        drawerOpen={drawerOpen}
        analyticsOpen={analyticsOpen}
        onSelectTool={(tool) => controllerRef.current?.setTool(tool)}
      />

      <TelemetryPanel
        open={analyticsOpen}
        drawerOpen={drawerOpen}
        analytics={analytics}
        onClose={() => setAnalyticsOpen(false)}
        onHoverClade={(id) => controllerRef.current?.setHoveredClade(id)}
        onTogglePinClade={(id) => controllerRef.current?.togglePinnedClade(id)}
        onExportCsv={() => controllerRef.current?.exportCsv()}
        onExportJson={() => controllerRef.current?.exportJson()}
      />

      <ControlDrawer
        open={drawerOpen}
        hud={hud}
        onClose={() => setDrawerOpen(false)}
        onTogglePlay={() => controllerRef.current?.togglePlay()}
        onStep={() => controllerRef.current?.stepOnce()}
        onReset={(seed) => controllerRef.current?.reset(seed)}
        onSetSpeed={(spd) => controllerRef.current?.setSpeed(spd)}
        onSetInitialPopulation={(h, c) => controllerRef.current?.setInitialPopulation(h, c)}
        onSetEnvironment={(patch) => controllerRef.current?.setEnvironment(patch)}
        onToggleFamine={() => controllerRef.current?.toggleFamine()}
        onToggleHeatWave={() => controllerRef.current?.toggleHeatWave()}
        onToggleIceAge={() => controllerRef.current?.toggleIceAge()}
        onToggleBarrierWall={() => controllerRef.current?.toggleBarrierWall()}
        onClearObstacles={() => controllerRef.current?.clearObstacles()}
        onSetVisualToggle={(k, v) => controllerRef.current?.setVisualToggle(k, v)}
      />
    </section>
  );
}
