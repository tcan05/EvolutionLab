import {
  DIET_HERBIVORE,
  type CladeNode,
  type PhysicalTraits,
  type SimulationEngine,
  type SimulationSnapshot,
  type TelemetrySample,
} from '../engine/index.ts';
import { fitArenaToViewport, type CameraState } from '../sandbox/camera.ts';
import { OrganicRenderer } from '../sandbox/organic-renderer.ts';
import { TrailStore } from '../sandbox/trails.ts';
import {
  computeChamberStats,
  createExperimentEngines,
  evaluateAbVerdict,
  evaluateMilestones,
  getDefaultVariables,
  getExperimentDef,
  type AbVerdict,
  type AchievedMilestones,
  type ChamberStats,
  type ExperimentId,
  type VariableValues,
} from './experiments.ts';

export type LabSpeed = 1 | 2 | 5 | 10;

export interface AbDeltaPoint {
  readonly tick: number;
  readonly popA: number;
  readonly popB: number;
  readonly speedA: number;
  readonly speedB: number;
  readonly sizeA: number;
  readonly sizeB: number;
  readonly effA: number;
  readonly effB: number;
  readonly cladesA: number;
  readonly cladesB: number;
}

export interface LabUiState {
  readonly experimentId: ExperimentId;
  readonly isAb: boolean;
  readonly isRunning: boolean;
  readonly speedMultiplier: LabSpeed;
  readonly tick: number;
  readonly fps: number;
  readonly primaryPop: number;
  readonly primaryHerbivores: number;
  readonly primaryCarnivores: number;
  readonly secondaryPop: number;
  readonly variables: VariableValues;
  readonly pendingVariables: VariableValues;
  readonly hasPendingChanges: boolean;
  readonly milestones: AchievedMilestones;
  readonly samples: readonly TelemetrySample[];
  readonly clades: readonly CladeNode[];
  readonly secondaryClades: readonly CladeNode[];
  readonly hoveredCladeId: number | null;
  readonly pinnedCladeId: number | null;
  readonly inspectedCladeLiveTraits: PhysicalTraits | null;
  readonly activeTreeGroup: 'primary' | 'secondary';
  readonly chambers: ChamberStats | null;
  readonly abSeries: readonly AbDeltaPoint[];
  readonly abVerdict: AbVerdict | null;
  readonly announcement: string;
}

interface CanvasBinding {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  camera: CameraState;
  trails: TrailStore;
  observer: ResizeObserver;
}

const EMIT_THROTTLE_MS = 250;
const MAX_TICKS_PER_FRAME = 12;
const MAX_AB_POINTS = 300;

function countHerbivores(engine: SimulationEngine): number {
  const view = engine.getRenderView();
  let count = 0;
  for (let i = 0; i < view.agentCount; i++) {
    if (view.agentDiet[i] === DIET_HERBIVORE) count++;
  }
  return count;
}

/**
 * Dedicated non-React simulation & canvas controller for Experiment Lab (/lab).
 * Supports single-arena experiments (1-3) and synchronized A/B side-by-side runs (4).
 */
export class LabController {
  private readonly renderer = new OrganicRenderer();
  private readonly onStateChange: (state: LabUiState) => void;

  private experimentId: ExperimentId = 'metabolic-tradeoffs';
  private variables: VariableValues;
  private pendingVariables: VariableValues;
  private primaryEngine!: SimulationEngine;
  private secondaryEngine: SimulationEngine | null = null;

  private primaryCanvas: CanvasBinding | null = null;
  private secondaryCanvas: CanvasBinding | null = null;

  private isRunning = false;
  private speedMultiplier: LabSpeed = 2;
  private tickAccumulator = 0;
  private animTimeSeconds = 0;
  private lastFrameMs = 0;
  private lastEmitMs = 0;
  private fps = 60;
  private rafId: number | null = null;

  private milestones: AchievedMilestones = {};
  private abSeries: AbDeltaPoint[] = [];
  private lastRecordedAbTick = -1;
  private hoveredCladeId: number | null = null;
  private pinnedCladeId: number | null = null;
  private activeTreeGroup: 'primary' | 'secondary' = 'primary';
  private announcement = '';
  private reducedMotionQuery: MediaQueryList | null = null;
  private reducedMotion = false;

  constructor(onStateChange: (state: LabUiState) => void, initialExperiment: ExperimentId = 'metabolic-tradeoffs') {
    this.onStateChange = onStateChange;
    this.experimentId = initialExperiment;
    const def = getExperimentDef(initialExperiment);
    this.variables = getDefaultVariables(def);
    this.pendingVariables = { ...this.variables };
    this.initEngines();
  }

  mountCanvases(primary: HTMLCanvasElement, secondary: HTMLCanvasElement | null): void {
    this.unmountCanvases();
    this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion = this.reducedMotionQuery.matches;
    this.reducedMotionQuery.addEventListener('change', this.handleReducedMotion);

    this.primaryCanvas = this.bindCanvas(primary, 'primary');
    if (secondary && this.secondaryEngine) {
      this.secondaryCanvas = this.bindCanvas(secondary, 'secondary');
    }

    this.drawAll();
    this.emitState();

    if (this.rafId === null) {
      this.lastFrameMs = performance.now();
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unmountCanvases();
  }

  selectExperiment(id: ExperimentId): void {
    const def = getExperimentDef(id);
    this.experimentId = id;
    this.variables = getDefaultVariables(def);
    this.pendingVariables = { ...this.variables };
    this.isRunning = false;
    this.tickAccumulator = 0;
    this.hoveredCladeId = null;
    this.pinnedCladeId = null;
    this.activeTreeGroup = 'primary';
    this.initEngines();
    this.resetBindingTrailsAndCameras();
    this.drawAll();
    this.emitState(`Loaded ${def.title}`);
  }

  setHoveredClade(id: number | null): void {
    if (this.hoveredCladeId === id) return;
    this.hoveredCladeId = id;
    if (!this.isRunning) this.drawAll();
    this.emitState();
  }

  togglePinnedClade(id: number | null): void {
    const next = id !== null && this.pinnedCladeId === id ? null : id;
    this.pinnedCladeId = next;
    if (!this.isRunning) this.drawAll();
    this.emitState(next === null ? 'Clade highlight cleared' : `Highlighted clade ${next}`);
  }

  setActiveTreeGroup(group: 'primary' | 'secondary'): void {
    if (this.activeTreeGroup === group) return;
    this.activeTreeGroup = group;
    this.hoveredCladeId = null;
    this.pinnedCladeId = null;
    if (!this.isRunning) this.drawAll();
    this.emitState();
  }

  togglePlay(): void {
    this.isRunning = !this.isRunning;
    if (!this.isRunning) {
      this.tickAccumulator = 0;
    }
    this.emitState(this.isRunning ? 'Experiment running' : 'Experiment paused');
  }

  stepOnce(): void {
    this.isRunning = false;
    this.stepEngines(1);
    this.drawAll();
    this.emitState(`Stepped to tick ${this.primaryEngine.getRenderView().tick}`);
  }

  setSpeed(speed: LabSpeed): void {
    this.speedMultiplier = speed;
    this.tickAccumulator = 0;
    this.emitState(`Experiment speed set to ${speed}x`);
  }

  setPendingVariable(id: string, value: number | string): void {
    this.pendingVariables = { ...this.pendingVariables, [id]: value };
    this.emitState();
  }

  applyAndReset(): void {
    this.variables = { ...this.pendingVariables };
    this.tickAccumulator = 0;
    this.initEngines();
    this.resetBindingTrailsAndCameras();
    this.drawAll();
    this.emitState('Applied parameters and reset experiment');
  }

  reset(): void {
    this.isRunning = false;
    this.tickAccumulator = 0;
    this.pendingVariables = { ...this.variables };
    this.initEngines();
    this.resetBindingTrailsAndCameras();
    this.drawAll();
    this.emitState('Experiment reset');
  }

  exportSnapshot(target: 'primary' | 'control' | 'experimental' = 'primary'): SimulationSnapshot {
    if (target === 'experimental' && this.secondaryEngine) {
      return this.secondaryEngine.exportSnapshot();
    }
    return this.primaryEngine.exportSnapshot();
  }

  private initEngines(): void {
    const { primary, secondary } = createExperimentEngines(this.experimentId, this.variables);
    this.primaryEngine = primary;
    this.secondaryEngine = secondary;
    this.hoveredCladeId = null;
    this.pinnedCladeId = null;
    this.milestones = {};
    this.abSeries = [];
    this.lastRecordedAbTick = -1;
    this.recordAbPointIfNeeded();
  }

  private bindCanvas(canvas: HTMLCanvasElement, slot: 'primary' | 'secondary'): CanvasBinding {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    const initialEngine = slot === 'primary' ? this.primaryEngine : this.secondaryEngine!;
    const cfg = initialEngine.getConfig();
    const binding: CanvasBinding = {
      canvas,
      ctx,
      width: 600,
      height: 360,
      camera: fitArenaToViewport(cfg.arenaWidth, cfg.arenaHeight, 600, 360, 20),
      trails: new TrailStore(),
      observer: new ResizeObserver(() => {
        const engine = slot === 'primary' ? this.primaryEngine : this.secondaryEngine;
        if (!engine) return;
        this.resizeBinding(binding, engine);
        this.drawAll();
      }),
    };
    this.resizeBinding(binding, initialEngine);
    if (canvas.parentElement) {
      binding.observer.observe(canvas.parentElement);
    }
    return binding;
  }

  private unmountCanvases(): void {
    this.reducedMotionQuery?.removeEventListener('change', this.handleReducedMotion);
    this.reducedMotionQuery = null;
    this.primaryCanvas?.observer.disconnect();
    this.secondaryCanvas?.observer.disconnect();
    this.primaryCanvas = null;
    this.secondaryCanvas = null;
  }

  private resetBindingTrailsAndCameras(): void {
    if (this.primaryCanvas) {
      this.primaryCanvas.trails.clear();
      this.resizeBinding(this.primaryCanvas, this.primaryEngine);
    }
    if (this.secondaryCanvas && this.secondaryEngine) {
      this.secondaryCanvas.trails.clear();
      this.resizeBinding(this.secondaryCanvas, this.secondaryEngine);
    }
  }

  private resizeBinding(binding: CanvasBinding, engine: SimulationEngine): void {
    const parent = binding.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    binding.width = w;
    binding.height = h;
    binding.canvas.width = Math.round(w * dpr);
    binding.canvas.height = Math.round(h * dpr);
    binding.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cfg = engine.getConfig();
    binding.camera = fitArenaToViewport(cfg.arenaWidth, cfg.arenaHeight, w, h, 20);
  }

  private readonly handleReducedMotion = (e: MediaQueryListEvent): void => {
    this.reducedMotion = e.matches;
  };

  private readonly loop = (nowMs: number): void => {
    const dtMs = Math.min(100, Math.max(0, nowMs - this.lastFrameMs));
    this.lastFrameMs = nowMs;

    if (dtMs > 0) {
      this.fps = this.fps * 0.9 + (1000 / dtMs) * 0.1;
    }

    if (this.isRunning) {
      this.animTimeSeconds += dtMs * 0.001;
      const expectedTicks = (dtMs / (1000 / 60)) * this.speedMultiplier;
      this.tickAccumulator = Math.min(this.tickAccumulator + expectedTicks, MAX_TICKS_PER_FRAME);
      const steps = Math.min(MAX_TICKS_PER_FRAME, Math.floor(this.tickAccumulator));
      if (steps > 0) {
        this.tickAccumulator -= steps;
        this.stepEngines(steps);
      }
    }

    this.drawAll();

    if (nowMs - this.lastEmitMs >= EMIT_THROTTLE_MS) {
      this.lastEmitMs = nowMs;
      this.emitState();
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private stepEngines(ticks: number): void {
    this.primaryEngine.step(ticks);
    this.primaryCanvas?.trails.record(this.primaryEngine.getRenderView());

    if (this.secondaryEngine) {
      this.secondaryEngine.step(ticks);
      this.secondaryCanvas?.trails.record(this.secondaryEngine.getRenderView());
    }

    this.milestones = evaluateMilestones(this.experimentId, {
      primary: this.primaryEngine,
      secondary: this.secondaryEngine,
      previous: this.milestones,
    });
    this.recordAbPointIfNeeded();
  }

  private recordAbPointIfNeeded(): void {
    if (!this.secondaryEngine) return;
    const latA = this.primaryEngine.getLatestTelemetry();
    const latB = this.secondaryEngine.getLatestTelemetry();
    if (!latA || !latB) return;
    const tick = Math.min(latA.tick, latB.tick);
    if (tick === this.lastRecordedAbTick) return;
    this.lastRecordedAbTick = tick;

    if (this.abSeries.length >= MAX_AB_POINTS) {
      this.abSeries.shift();
    }
    this.abSeries.push({
      tick,
      popA: latA.totalAgents,
      popB: latB.totalAgents,
      speedA: latA.traits.speed.mean,
      speedB: latB.traits.speed.mean,
      sizeA: latA.traits.size.mean,
      sizeB: latB.traits.size.mean,
      effA: latA.traits.energyEfficiency.mean * 100,
      effB: latB.traits.energyEfficiency.mean * 100,
      cladesA: this.primaryEngine.getPhylogeny().length,
      cladesB: this.secondaryEngine.getPhylogeny().length,
    });
  }

  private drawAll(): void {
    const highlightId = this.hoveredCladeId ?? this.pinnedCladeId;
    if (this.primaryCanvas) {
      this.drawBinding(
        this.primaryCanvas,
        this.primaryEngine,
        this.activeTreeGroup === 'primary' ? highlightId : null,
      );
    }
    if (this.secondaryCanvas && this.secondaryEngine) {
      this.drawBinding(
        this.secondaryCanvas,
        this.secondaryEngine,
        this.activeTreeGroup === 'secondary' ? highlightId : null,
      );
    }
  }

  private drawBinding(
    binding: CanvasBinding,
    engine: SimulationEngine,
    highlightedCladeId: number | null = null,
  ): void {
    const cfg = engine.getConfig();
    this.renderer.render(binding.ctx, engine.getRenderView(), binding.trails, {
      viewportWidth: binding.width,
      viewportHeight: binding.height,
      arenaWidth: cfg.arenaWidth,
      arenaHeight: cfg.arenaHeight,
      camera: binding.camera,
      animTimeSeconds: this.animTimeSeconds,
      reducedMotion: this.reducedMotion,
      selectedAgentId: null,
      highlightedCladeId,
      hoveredObstacleId: null,
      draftObstacle: null,
      visionCones: false,
      energyBars: false,
      neuralFocus: false,
      trails: true,
    });
  }

  private emitState(announcement?: string): void {
    if (announcement !== undefined) {
      this.announcement = announcement;
    }
    const def = getExperimentDef(this.experimentId);
    const primaryView = this.primaryEngine.getRenderView();
    const primaryHerbivores = countHerbivores(this.primaryEngine);
    const secondaryPop = this.secondaryEngine
      ? this.secondaryEngine.getRenderView().agentCount
      : 0;

    let hasPendingChanges = false;
    for (const key of Object.keys(this.variables)) {
      if (this.variables[key] !== this.pendingVariables[key]) {
        hasPendingChanges = true;
        break;
      }
    }

    const inspectedId = this.hoveredCladeId ?? this.pinnedCladeId;
    const treeEngine =
      this.activeTreeGroup === 'secondary' && this.secondaryEngine
        ? this.secondaryEngine
        : this.primaryEngine;

    this.onStateChange({
      experimentId: this.experimentId,
      isAb: def.isAb,
      isRunning: this.isRunning,
      speedMultiplier: this.speedMultiplier,
      tick: primaryView.tick,
      fps: Math.round(this.fps),
      primaryPop: primaryView.agentCount,
      primaryHerbivores,
      primaryCarnivores: primaryView.agentCount - primaryHerbivores,
      secondaryPop,
      variables: { ...this.variables },
      pendingVariables: { ...this.pendingVariables },
      hasPendingChanges,
      milestones: { ...this.milestones },
      samples: this.primaryEngine.getTelemetry(),
      clades: this.primaryEngine.getPhylogeny(),
      secondaryClades: this.secondaryEngine ? this.secondaryEngine.getPhylogeny() : [],
      hoveredCladeId: this.hoveredCladeId,
      pinnedCladeId: this.pinnedCladeId,
      inspectedCladeLiveTraits:
        inspectedId !== null ? treeEngine.getCladeLiveTraits(inspectedId) : null,
      activeTreeGroup: this.activeTreeGroup,
      chambers:
        this.experimentId === 'allopatric-speciation'
          ? computeChamberStats(primaryView, this.primaryEngine.getConfig().arenaWidth * 0.5)
          : null,
      abSeries: [...this.abSeries],
      abVerdict:
        def.isAb && this.secondaryEngine
          ? evaluateAbVerdict(
              this.primaryEngine,
              this.secondaryEngine,
              String(this.variables.treatment ?? 'mutation'),
            )
          : null,
      announcement: this.announcement,
    });
  }
}
