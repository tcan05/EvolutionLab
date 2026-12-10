import {
  DIET_HERBIVORE,
  SimulationEngine,
  clamp,
  type AgentSnapshot,
  type BrainActivations,
  type CladeNode,
  type EnvironmentState,
  type Obstacle,
  type PhysicalTraits,
  type ReproductionMode,
  type RuntimeConfigPatch,
  type SimulationSnapshot,
  type TelemetrySample,
} from '../engine/index.ts';
import {
  fitArenaToViewport,
  hitTestAgent,
  hitTestObstacle,
  panByScreenDelta,
  screenToWorld,
  zoomAtScreenPoint,
  type CameraState,
  type Point2D,
} from './camera.ts';
import { OrganicRenderer } from './organic-renderer.ts';
import {
  formatTelemetryCsv,
  formatTelemetryJson,
  triggerFileDownload,
  type TelemetryEvent,
  type TelemetryEventKind,
} from './telemetry-export.ts';
import { TrailStore } from './trails.ts';

export type CanvasTool = 'inspect' | 'drop-food' | 'paint-barrier' | 'erase-barrier';
export type SpeedMultiplier = 0.5 | 1 | 2 | 5 | 10;

export interface VisualToggles {
  visionCones: boolean;
  energyBars: boolean;
  neuralFocus: boolean;
  trails: boolean;
}

export const DEFAULT_VISUAL_TOGGLES: VisualToggles = {
  visionCones: false,
  energyBars: true,
  neuralFocus: false,
  trails: false,
};

export interface SandboxHudState {
  tick: number;
  fps: number;
  isRunning: boolean;
  speedMultiplier: SpeedMultiplier;
  seed: number;
  herbivoreCount: number;
  carnivoreCount: number;
  foodCount: number;
  carrionCount: number;
  activeClades: number;
  meanGeneration: number;
  reproductionMode: ReproductionMode;
  dietMutationChance: number;
  allowCarnivoreCannibalism: boolean;
  speciationThreshold: number;
  environment: EnvironmentState;
  visualToggles: VisualToggles;
  activeTool: CanvasTool;
  hasBarrierWall: boolean;
  obstacleCount: number;
  zoomPercent: number;
  selectedAgent: AgentSnapshot | null;
  watchedBrain: BrainActivations | null;
  pinnedCladeId: number | null;
  followSelected: boolean;
  initialHerbivores: number;
  initialCarnivores: number;
  hasPendingResetConfig: boolean;
  announcement: string;
}

export interface AnalyticsState {
  samples: readonly TelemetrySample[];
  baseline: TelemetrySample | null;
  clades: readonly CladeNode[];
  events: readonly TelemetryEvent[];
  currentTick: number;
  pinnedCladeId: number | null;
  hoveredCladeId: number | null;
  inspectedCladeLiveTraits: PhysicalTraits | null;
}

const HUD_THROTTLE_MS = 220;
const ANALYTICS_THROTTLE_MS = 350;
const MAX_EVENTS = 100;
const MAX_TICKS_PER_FRAME = 12;
const BARRIER_WALL_WIDTH = 28;

/**
 * Non-React simulation & Canvas 2D bridge controller.
 * Runs the RAF loop outside React and pushes throttled HUD snapshots (~4.5 Hz).
 */
export class SandboxController {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly engine: SimulationEngine;
  private readonly renderer: OrganicRenderer;
  private readonly trails = new TrailStore();
  private readonly onHudChange: (state: SandboxHudState) => void;

  private camera: CameraState;
  private viewportWidth = 800;
  private viewportHeight = 600;

  private isRunning = false;
  private speedMultiplier: SpeedMultiplier = 1;
  private tickAccumulator = 0;
  private animTimeSeconds = 0;
  private lastFrameMs = 0;
  private lastHudEmitMs = 0;
  private lastAnalyticsEmitMs = 0;
  private fps = 60;
  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private onAnalyticsChange: ((state: AnalyticsState) => void) | null = null;
  private analyticsOpen = false;
  private treeOpen = false;
  private events: TelemetryEvent[] = [];
  private pinnedCladeId: number | null = null;
  private hoveredCladeId: number | null = null;

  private activeTool: CanvasTool = 'inspect';
  private visualToggles: VisualToggles = { ...DEFAULT_VISUAL_TOGGLES };
  private selectedAgentId: number | null = null;
  private followSelected = false;
  private barrierWallId: number | null = null;
  private hoveredObstacleId: number | null = null;
  private draftObstacle: Omit<Obstacle, 'id'> | null = null;
  private initialHerbivores = 40;
  private initialCarnivores = 8;
  private announcement = '';

  private activePointerId: number | null = null;
  private dragStartScreenX = 0;
  private dragStartScreenY = 0;
  private lastPointerScreenX = 0;
  private lastPointerScreenY = 0;
  private dragStartWorldX = 0;
  private dragStartWorldY = 0;
  private pointerMoved = false;
  private lastFoodDropMs = 0;
  private readonly worldScratch: Point2D = { x: 0, y: 0 };

  private reducedMotionQuery: MediaQueryList | null = null;
  private reducedMotion = false;

  constructor(canvas: HTMLCanvasElement, onHudChange: (state: SandboxHudState) => void) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }
    this.canvas = canvas;
    this.ctx = ctx;
    this.onHudChange = onHudChange;
    this.engine = new SimulationEngine({
      initialHerbivores: this.initialHerbivores,
      initialCarnivores: this.initialCarnivores,
      senescenceEnabled: true,
      carrionEnabled: true,
    });
    this.renderer = new OrganicRenderer();
    const cfg = this.engine.getConfig();
    this.camera = fitArenaToViewport(cfg.arenaWidth, cfg.arenaHeight, 1000, 700);
  }

  mount(): void {
    this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion = this.reducedMotionQuery.matches;
    this.reducedMotionQuery.addEventListener('change', this.handleReducedMotionChange);

    this.resizeCanvasToContainer(true);
    this.resizeObserver = new ResizeObserver(() => this.resizeCanvasToContainer(false));
    if (this.canvas.parentElement) {
      this.resizeObserver.observe(this.canvas.parentElement);
    }

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });

    this.emitHud('Simulation initialized');
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.reducedMotionQuery?.removeEventListener('change', this.handleReducedMotionChange);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    this.canvas.removeEventListener('wheel', this.handleWheel);
  }

  togglePlay(): void {
    this.isRunning = !this.isRunning;
    if (!this.isRunning) {
      this.tickAccumulator = 0;
    }
    this.emitHud(this.isRunning ? 'Simulation resumed' : 'Simulation paused');
  }

  stepOnce(): void {
    this.isRunning = false;
    this.engine.step(1);
    this.trails.record(this.engine.getRenderView());
    this.drawFrame();
    this.emitHud(`Stepped to tick ${this.engine.getRenderView().tick}`);
    this.emitAnalytics(true);
  }

  setSpeed(speed: SpeedMultiplier): void {
    this.speedMultiplier = speed;
    this.tickAccumulator = 0;
    this.emitHud(`Simulation speed set to ${speed}x`);
  }

  reset(newSeed?: number): void {
    const cfg = this.engine.getConfig();
    const seed = newSeed !== undefined ? Math.max(0, Math.floor(newSeed)) : cfg.seed;
    this.engine.reset({
      ...cfg,
      seed,
      initialHerbivores: this.initialHerbivores,
      initialCarnivores: this.initialCarnivores,
    });
    this.cancelActivePointer();
    this.trails.clear();
    this.selectedAgentId = null;
    this.followSelected = false;
    this.barrierWallId = null;
    this.hoveredObstacleId = null;
    this.pinnedCladeId = null;
    this.hoveredCladeId = null;
    this.events = [];
    this.tickAccumulator = 0;
    this.drawFrame();
    this.emitHud(`Simulation reset with seed ${seed}`);
    this.emitAnalytics(true);
  }

  importSnapshot(snapshot: SimulationSnapshot): void {
    this.engine.importSnapshot(snapshot);
    const cfg = this.engine.getConfig();
    this.initialHerbivores = cfg.initialHerbivores;
    this.initialCarnivores = cfg.initialCarnivores;
    this.cancelActivePointer();
    this.trails.clear();
    this.selectedAgentId = null;
    this.followSelected = false;
    this.hoveredObstacleId = null;
    this.pinnedCladeId = null;
    this.hoveredCladeId = null;
    this.events = [];
    this.tickAccumulator = 0;

    const wall = this.engine
      .getObstacles()
      .find(
        (o) =>
          o.height >= cfg.arenaHeight * 0.85 &&
          Math.abs(o.x + o.width * 0.5 - cfg.arenaWidth * 0.5) <= 40,
      );
    this.barrierWallId = wall ? wall.id : null;
    this.resetCamera();
    this.drawFrame();
    this.emitHud('Loaded experiment state into Sandbox');
    this.emitAnalytics(true);
  }

  setInitialPopulation(herbivores: number, carnivores: number): void {
    this.initialHerbivores = clamp(Math.round(herbivores), 0, 200);
    this.initialCarnivores = clamp(Math.round(carnivores), 0, 80);
    this.emitHud();
  }

  setEnvironment(patch: Partial<EnvironmentState>): void {
    this.engine.setEnvironment(patch);
    if (!this.isRunning) this.drawFrame();
    this.emitHud();
  }

  updateRuntimeConfig(patch: RuntimeConfigPatch): void {
    this.engine.updateRuntimeConfig(patch);
    this.emitHud();
    if (patch.speciationThreshold !== undefined) {
      this.emitAnalytics(true);
    }
  }

  toggleFamine(): void {
    const current = this.engine.getEnvironment().foodRegenMultiplier;
    const next = current < 0.5 ? 1 : 0.15;
    this.engine.setEnvironment({ foodRegenMultiplier: next });
    if (next < 0.5) {
      this.recordEvent('famine', 'Famine');
    }
    this.emitHud(next < 0.5 ? 'Famine activated' : 'Famine ended');
    this.emitAnalytics(true);
  }

  toggleHeatWave(): void {
    const current = this.engine.getEnvironment().temperature;
    const next = current >= 0.85 ? 0.5 : 0.92;
    this.engine.setEnvironment({ temperature: next });
    this.recordEvent(
      next >= 0.85 ? 'heat-wave' : 'climate-reset',
      next >= 0.85 ? 'Heat Wave' : 'Temperate',
    );
    this.emitHud(next >= 0.85 ? 'Heat Wave activated' : 'Climate restored to temperate');
    this.emitAnalytics(true);
  }

  toggleIceAge(): void {
    const current = this.engine.getEnvironment().temperature;
    const next = current <= 0.15 ? 0.5 : 0.08;
    this.engine.setEnvironment({ temperature: next });
    this.recordEvent(
      next <= 0.15 ? 'ice-age' : 'climate-reset',
      next <= 0.15 ? 'Ice Age' : 'Temperate',
    );
    this.emitHud(next <= 0.15 ? 'Ice Age activated' : 'Climate restored to temperate');
    this.emitAnalytics(true);
  }

  toggleBarrierWall(): void {
    if (this.barrierWallId !== null) {
      this.engine.removeObstacle(this.barrierWallId);
      this.barrierWallId = null;
      this.recordEvent('barrier-removed', 'Barrier Removed');
      this.drawFrame();
      this.emitHud('Central barrier wall removed');
      this.emitAnalytics(true);
      return;
    }

    const cfg = this.engine.getConfig();
    const obs = this.engine.addObstacle({
      x: cfg.arenaWidth * 0.5 - BARRIER_WALL_WIDTH * 0.5,
      y: 0,
      width: BARRIER_WALL_WIDTH,
      height: cfg.arenaHeight,
    });
    this.barrierWallId = obs.id;
    this.recordEvent('barrier-added', 'Barrier Wall');
    this.drawFrame();
    this.emitHud('Central barrier wall added');
    this.emitAnalytics(true);
  }

  clearObstacles(): void {
    this.engine.clearObstacles();
    this.barrierWallId = null;
    this.hoveredObstacleId = null;
    this.drawFrame();
    this.emitHud('All obstacles cleared');
  }

  setTool(tool: CanvasTool): void {
    this.cancelActivePointer();
    this.activeTool = tool;
    this.hoveredObstacleId = null;
    if (!this.isRunning) this.drawFrame();
    this.emitHud(`Active tool: ${tool}`);
  }

  setVisualToggle(key: keyof VisualToggles, value: boolean): void {
    this.visualToggles = { ...this.visualToggles, [key]: value };
    if (!this.isRunning) this.drawFrame();
    this.emitHud();
  }

  selectAgent(id: number | null): void {
    this.selectedAgentId = id;
    this.engine.setWatchedAgent(id);
    if (id === null) {
      this.followSelected = false;
    }
    if (!this.isRunning) this.drawFrame();
    this.emitHud(id === null ? 'Creature deselected' : `Selected organism ${id}`);
  }

  setAnalyticsSubscriber(fn: ((state: AnalyticsState) => void) | null): void {
    this.onAnalyticsChange = fn;
    if (fn && (this.analyticsOpen || this.treeOpen)) {
      this.emitAnalytics(true);
    }
  }

  setAnalyticsOpen(open: boolean): void {
    this.analyticsOpen = open;
    if (open) {
      this.emitAnalytics(true);
    } else if (!this.treeOpen && this.hoveredCladeId !== null) {
      this.hoveredCladeId = null;
      if (!this.isRunning) this.drawFrame();
      this.emitAnalytics(true);
    }
  }

  setTreeOpen(open: boolean): void {
    this.treeOpen = open;
    if (open) {
      this.emitAnalytics(true);
    } else if (!this.analyticsOpen && this.hoveredCladeId !== null) {
      this.hoveredCladeId = null;
      if (!this.isRunning) this.drawFrame();
      this.emitAnalytics(true);
    }
  }

  setHoveredClade(id: number | null): void {
    if (this.hoveredCladeId === id) return;
    this.hoveredCladeId = id;
    if (!this.isRunning) this.drawFrame();
    this.emitAnalytics(true);
  }

  togglePinnedClade(id: number | null): void {
    const next = id !== null && this.pinnedCladeId === id ? null : id;
    this.pinnedCladeId = next;
    if (next === null) {
      this.hoveredCladeId = null;
    }
    if (!this.isRunning) this.drawFrame();
    this.emitHud(next === null ? 'Clade highlight cleared' : `Highlighted clade ${next}`);
    this.emitAnalytics(true);
  }

  pinClade(id: number): void {
    this.pinnedCladeId = id;
    if (!this.isRunning) this.drawFrame();
    this.emitHud(`Highlighted clade ${id}`);
    this.emitAnalytics(true);
  }

  focusClade(cladeId: number): boolean {
    const pos = this.engine.getCladeRepresentativePosition(cladeId);
    this.pinnedCladeId = cladeId;
    this.hoveredCladeId = null;
    if (!pos) {
      if (!this.isRunning) this.drawFrame();
      this.emitHud(`Clade ${cladeId} has no living organisms`);
      this.emitAnalytics(true);
      return false;
    }
    this.followSelected = false;
    this.camera = {
      x: pos.x,
      y: pos.y,
      zoom: Math.max(this.camera.zoom, 1.15),
    };
    if (!this.isRunning) this.drawFrame();
    this.emitHud(`Located clade ${cladeId} on canvas`);
    this.emitAnalytics(true);
    return true;
  }

  exportCsv(): void {
    const tick = this.engine.getRenderView().tick;
    const csv = formatTelemetryCsv(this.engine.getTelemetry());
    triggerFileDownload(`evolab-telemetry-tick-${tick}.csv`, csv, 'text/csv;charset=utf-8');
    this.emitHud('Exported telemetry CSV');
  }

  exportJson(): void {
    const tick = this.engine.getRenderView().tick;
    const json = formatTelemetryJson({
      config: this.engine.getConfig(),
      exportedAtTick: tick,
      events: this.events,
      phylogeny: this.engine.getPhylogeny(),
      telemetry: this.engine.getTelemetry(),
    });
    triggerFileDownload(`evolab-run-tick-${tick}.json`, json, 'application/json;charset=utf-8');
    this.emitHud('Exported simulation JSON');
  }

  toggleFollowSelected(): void {
    if (this.selectedAgentId === null) return;
    this.followSelected = !this.followSelected;
    this.emitHud();
  }

  zoomBy(factor: number): void {
    this.camera = zoomAtScreenPoint(
      this.camera,
      factor,
      this.viewportWidth * 0.5,
      this.viewportHeight * 0.5,
      this.viewportWidth,
      this.viewportHeight,
    );
    if (!this.isRunning) this.drawFrame();
    this.emitHud();
  }

  resetCamera(): void {
    this.followSelected = false;
    const cfg = this.engine.getConfig();
    this.camera = fitArenaToViewport(
      cfg.arenaWidth,
      cfg.arenaHeight,
      this.viewportWidth,
      this.viewportHeight,
    );
    if (!this.isRunning) this.drawFrame();
    this.emitHud('Camera fitted to arena');
  }

  private readonly loop = (nowMs: number): void => {
    const dtMs = Math.min(100, Math.max(0, nowMs - this.lastFrameMs));
    this.lastFrameMs = nowMs;

    if (dtMs > 0) {
      const instantFps = 1000 / dtMs;
      this.fps = this.fps * 0.9 + instantFps * 0.1;
    }

    if (this.isRunning) {
      this.animTimeSeconds += dtMs * 0.001;
      const expectedTicks = (dtMs / (1000 / 60)) * this.speedMultiplier;
      this.tickAccumulator = Math.min(this.tickAccumulator + expectedTicks, MAX_TICKS_PER_FRAME);
      const steps = Math.min(MAX_TICKS_PER_FRAME, Math.floor(this.tickAccumulator));
      if (steps > 0) {
        this.tickAccumulator -= steps;
        this.engine.step(steps);
        this.trails.record(this.engine.getRenderView());
      }
    }

    if (this.followSelected && this.selectedAgentId !== null) {
      const snap = this.engine.getAgentSnapshot(this.selectedAgentId);
      if (snap) {
        this.camera = { x: snap.x, y: snap.y, zoom: this.camera.zoom };
      } else {
        this.selectedAgentId = null;
        this.followSelected = false;
      }
    }

    this.drawFrame();

    if (nowMs - this.lastHudEmitMs >= HUD_THROTTLE_MS) {
      this.lastHudEmitMs = nowMs;
      this.emitHud();
    }
    if ((this.analyticsOpen || this.treeOpen) && nowMs - this.lastAnalyticsEmitMs >= ANALYTICS_THROTTLE_MS) {
      this.lastAnalyticsEmitMs = nowMs;
      this.emitAnalytics(false);
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private drawFrame(): void {
    const cfg = this.engine.getConfig();
    const view = this.engine.getRenderView();
    this.renderer.render(this.ctx, view, this.trails, {
      viewportWidth: this.viewportWidth,
      viewportHeight: this.viewportHeight,
      arenaWidth: cfg.arenaWidth,
      arenaHeight: cfg.arenaHeight,
      camera: this.camera,
      animTimeSeconds: this.animTimeSeconds,
      reducedMotion: this.reducedMotion,
      selectedAgentId: this.selectedAgentId,
      highlightedCladeId: this.hoveredCladeId ?? this.pinnedCladeId,
      hoveredObstacleId: this.hoveredObstacleId,
      draftObstacle: this.draftObstacle,
      visionCones: this.visualToggles.visionCones,
      energyBars: this.visualToggles.energyBars,
      neuralFocus: this.visualToggles.neuralFocus,
      trails: this.visualToggles.trails,
    });
  }

  private resizeCanvasToContainer(fitCamera: boolean): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    this.viewportWidth = w;
    this.viewportHeight = h;

    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (fitCamera) {
      const cfg = this.engine.getConfig();
      this.camera = fitArenaToViewport(cfg.arenaWidth, cfg.arenaHeight, w, h);
    }
    this.drawFrame();
  }

  private emitHud(announcement?: string): void {
    if (announcement !== undefined) {
      this.announcement = announcement;
    }
    const view = this.engine.getRenderView();
    const cfg = this.engine.getConfig();
    let herbivoreCount = 0;
    for (let i = 0; i < view.agentCount; i++) {
      if (view.agentDiet[i] === DIET_HERBIVORE) herbivoreCount++;
    }
    const carnivoreCount = view.agentCount - herbivoreCount;
    const latest = this.engine.getLatestTelemetry();

    const selectedAgent =
      this.selectedAgentId !== null ? this.engine.getAgentSnapshot(this.selectedAgentId) : null;
    if (this.selectedAgentId !== null && selectedAgent === null) {
      this.selectedAgentId = null;
      this.followSelected = false;
    }

    this.onHudChange({
      tick: view.tick,
      fps: Math.round(this.fps),
      isRunning: this.isRunning,
      speedMultiplier: this.speedMultiplier,
      seed: cfg.seed,
      herbivoreCount,
      carnivoreCount,
      foodCount: view.foodCount,
      carrionCount: view.carrionCount,
      activeClades: latest?.activeCladeCount ?? 0,
      meanGeneration: latest?.meanGeneration ?? 0,
      reproductionMode: cfg.reproductionMode,
      dietMutationChance: cfg.dietMutationChance,
      allowCarnivoreCannibalism: cfg.allowCarnivoreCannibalism,
      speciationThreshold: cfg.speciationThreshold,
      environment: { ...view.environment },
      visualToggles: { ...this.visualToggles },
      activeTool: this.activeTool,
      hasBarrierWall: this.barrierWallId !== null,
      obstacleCount: view.obstacles.length,
      zoomPercent: Math.round(this.camera.zoom * 100),
      selectedAgent,
      watchedBrain: selectedAgent ? this.engine.getWatchedBrainActivations() : null,
      pinnedCladeId: this.pinnedCladeId,
      followSelected: this.followSelected,
      initialHerbivores: this.initialHerbivores,
      initialCarnivores: this.initialCarnivores,
      hasPendingResetConfig:
        this.initialHerbivores !== cfg.initialHerbivores ||
        this.initialCarnivores !== cfg.initialCarnivores,
      announcement: this.announcement,
    });
  }

  private emitAnalytics(force: boolean): void {
    if (!this.onAnalyticsChange) return;
    if (!force && !this.analyticsOpen && !this.treeOpen) return;

    const inspectedId = this.hoveredCladeId ?? this.pinnedCladeId;
    this.onAnalyticsChange({
      samples: this.engine.getTelemetry(),
      baseline: this.engine.getBaselineTelemetry(),
      clades: this.engine.getPhylogeny(),
      events: [...this.events],
      currentTick: this.engine.getRenderView().tick,
      pinnedCladeId: this.pinnedCladeId,
      hoveredCladeId: this.hoveredCladeId,
      inspectedCladeLiveTraits:
        inspectedId !== null ? this.engine.getCladeLiveTraits(inspectedId) : null,
    });
  }

  private recordEvent(kind: TelemetryEventKind, label: string): void {
    if (this.events.length >= MAX_EVENTS) {
      this.events.shift();
    }
    this.events.push({
      tick: this.engine.getRenderView().tick,
      kind,
      label,
    });
  }

  private toCanvasPoint(e: PointerEvent | WheelEvent): { sx: number; sy: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      sx: e.clientX - rect.left,
      sy: e.clientY - rect.top,
    };
  }

  private readonly handleReducedMotionChange = (e: MediaQueryListEvent): void => {
    this.reducedMotion = e.matches;
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || this.activePointerId !== null) return;
    this.activePointerId = e.pointerId;
    this.canvas.setPointerCapture(e.pointerId);

    const { sx, sy } = this.toCanvasPoint(e);
    this.dragStartScreenX = sx;
    this.dragStartScreenY = sy;
    this.lastPointerScreenX = sx;
    this.lastPointerScreenY = sy;
    this.pointerMoved = false;

    screenToWorld(this.camera, sx, sy, this.viewportWidth, this.viewportHeight, this.worldScratch);
    this.dragStartWorldX = this.worldScratch.x;
    this.dragStartWorldY = this.worldScratch.y;

    if (this.activeTool === 'drop-food') {
      this.dropFoodAt(this.worldScratch.x, this.worldScratch.y);
      this.lastFoodDropMs = performance.now();
    } else if (this.activeTool === 'paint-barrier') {
      this.draftObstacle = { x: this.dragStartWorldX, y: this.dragStartWorldY, width: 0, height: 0 };
      if (!this.isRunning) this.drawFrame();
    }
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const { sx, sy } = this.toCanvasPoint(e);
    screenToWorld(this.camera, sx, sy, this.viewportWidth, this.viewportHeight, this.worldScratch);

    if (this.activePointerId === null) {
      if (this.activeTool === 'erase-barrier') {
        const hit = hitTestObstacle(
          this.engine.getRenderView().obstacles,
          this.worldScratch.x,
          this.worldScratch.y,
        );
        const nextHover = hit ? hit.id : null;
        if (nextHover !== this.hoveredObstacleId) {
          this.hoveredObstacleId = nextHover;
          if (!this.isRunning) this.drawFrame();
        }
      }
      return;
    }

    if (e.pointerId !== this.activePointerId) return;

    const totalMove = Math.hypot(sx - this.dragStartScreenX, sy - this.dragStartScreenY);
    if (totalMove > 4) {
      this.pointerMoved = true;
    }

    if (this.activeTool === 'inspect') {
      const dx = sx - this.lastPointerScreenX;
      const dy = sy - this.lastPointerScreenY;
      this.lastPointerScreenX = sx;
      this.lastPointerScreenY = sy;
      if (this.pointerMoved) {
        this.followSelected = false;
        this.camera = panByScreenDelta(this.camera, dx, dy);
        if (!this.isRunning) this.drawFrame();
      }
    } else if (this.activeTool === 'drop-food') {
      const now = performance.now();
      if (now - this.lastFoodDropMs >= 36) {
        this.dropFoodAt(this.worldScratch.x, this.worldScratch.y);
        this.lastFoodDropMs = now;
      }
    } else if (this.activeTool === 'paint-barrier' && this.draftObstacle) {
      const minX = Math.min(this.dragStartWorldX, this.worldScratch.x);
      const minY = Math.min(this.dragStartWorldY, this.worldScratch.y);
      const width = Math.abs(this.worldScratch.x - this.dragStartWorldX);
      const height = Math.abs(this.worldScratch.y - this.dragStartWorldY);
      this.draftObstacle = { x: minX, y: minY, width, height };
      if (!this.isRunning) this.drawFrame();
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;
    this.activePointerId = null;
    if (this.canvas.hasPointerCapture(e.pointerId)) {
      this.canvas.releasePointerCapture(e.pointerId);
    }

    const { sx, sy } = this.toCanvasPoint(e);
    screenToWorld(this.camera, sx, sy, this.viewportWidth, this.viewportHeight, this.worldScratch);

    if (this.activeTool === 'inspect' && !this.pointerMoved) {
      const hitId = hitTestAgent(
        this.engine.getRenderView(),
        this.worldScratch.x,
        this.worldScratch.y,
        Math.max(8, 12 / this.camera.zoom),
      );
      this.selectAgent(hitId);
    } else if (this.activeTool === 'paint-barrier' && this.draftObstacle) {
      const d = this.draftObstacle;
      this.draftObstacle = null;
      if (d.width >= 12 && d.height >= 12) {
        this.engine.addObstacle(d);
        this.emitHud('Barrier obstacle placed');
      }
      if (!this.isRunning) this.drawFrame();
    } else if (this.activeTool === 'erase-barrier') {
      const hit = hitTestObstacle(
        this.engine.getRenderView().obstacles,
        this.worldScratch.x,
        this.worldScratch.y,
      );
      if (hit) {
        this.engine.removeObstacle(hit.id);
        if (hit.id === this.barrierWallId) {
          this.barrierWallId = null;
        }
        this.hoveredObstacleId = null;
        if (!this.isRunning) this.drawFrame();
        this.emitHud('Barrier obstacle removed');
      }
    }
  };

  private cancelActivePointer(): void {
    if (this.activePointerId !== null && this.canvas.hasPointerCapture(this.activePointerId)) {
      this.canvas.releasePointerCapture(this.activePointerId);
    }
    this.activePointerId = null;
    this.draftObstacle = null;
  }

  private readonly handlePointerCancel = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointerId) return;
    this.cancelActivePointer();
    if (!this.isRunning) this.drawFrame();
  };

  private readonly handlePointerLeave = (): void => {
    if (this.hoveredObstacleId !== null) {
      this.hoveredObstacleId = null;
      if (!this.isRunning) this.drawFrame();
    }
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const { sx, sy } = this.toCanvasPoint(e);
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    this.camera = zoomAtScreenPoint(
      this.camera,
      factor,
      sx,
      sy,
      this.viewportWidth,
      this.viewportHeight,
    );
    if (!this.isRunning) this.drawFrame();
    this.emitHud();
  };

  private dropFoodAt(wx: number, wy: number): void {
    const cfg = this.engine.getConfig();
    if (wx < 0 || wy < 0 || wx > cfg.arenaWidth || wy > cfg.arenaHeight) return;
    const spawned = this.engine.spawnFood(wx, wy);
    if (spawned) {
      if (!this.isRunning) this.drawFrame();
      this.emitHud();
    }
  }
}
