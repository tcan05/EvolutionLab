import {
  CARNIVORE_FOV_HALF_ARC,
  CARRION_RADIUS,
  DIET_CARNIVORE,
  FOCUS_CARRION,
  FOCUS_FOOD,
  FOCUS_PREDATOR,
  FOCUS_PREY,
  FOOD_RADIUS,
  HERBIVORE_FOV_HALF_ARC,
  clamp,
  type Obstacle,
  type RenderView,
} from '../engine/index.ts';
import type { CameraState } from './camera.ts';
import { cladeHue } from './clade-color.ts';
import { TRAIL_POINT_COUNT, type TrailStore } from './trails.ts';

export interface RenderOptions {
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly arenaWidth: number;
  readonly arenaHeight: number;
  readonly camera: CameraState;
  readonly animTimeSeconds: number;
  readonly reducedMotion: boolean;
  readonly selectedAgentId: number | null;
  readonly highlightedCladeId: number | null;
  readonly hoveredObstacleId: number | null;
  readonly draftObstacle: Omit<Obstacle, 'id'> | null;
  readonly visionCones: boolean;
  readonly energyBars: boolean;
  readonly neuralFocus: boolean;
  readonly trails: boolean;
}

const HUE_BUCKETS = 24;
const GLOW_STAMP_SIZE = 64;
const MEMBRANE_POINTS = 10;

function thermalTintColor(localTemp: number): string {
  const delta = localTemp - 0.5;
  if (Math.abs(delta) <= 0.05) return 'rgba(0, 0, 0, 0)';
  const alpha = clamp((Math.abs(delta) - 0.05) * 0.36, 0, 0.16);
  return delta > 0
    ? `rgba(240, 88, 48, ${alpha.toFixed(3)})`
    : `rgba(74, 178, 248, ${alpha.toFixed(3)})`;
}

function createRadialStamp(hue: number, saturation: number, lightness: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = GLOW_STAMP_SIZE;
  canvas.height = GLOW_STAMP_SIZE;
  const gctx = canvas.getContext('2d');
  if (!gctx) return canvas;

  const half = GLOW_STAMP_SIZE * 0.5;
  const grad = gctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `hsla(${hue}, ${saturation}%, ${lightness}%, 0.55)`);
  grad.addColorStop(0.45, `hsla(${hue}, ${saturation}%, ${lightness}%, 0.18)`);
  grad.addColorStop(1, `hsla(${hue}, ${saturation}%, ${lightness}%, 0)`);
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, GLOW_STAMP_SIZE, GLOW_STAMP_SIZE);
  return canvas;
}

/**
 * High-FPS Canvas 2D dark-microscopy renderer with offscreen glow stamps
 * and zero per-frame object allocations in the draw loop.
 */
export class OrganicRenderer {
  private readonly glowStamps: HTMLCanvasElement[] = [];
  private readonly foodStamp: HTMLCanvasElement;
  private readonly carrionStamp: HTMLCanvasElement;
  private readonly membraneX = new Float32Array(MEMBRANE_POINTS);
  private readonly membraneY = new Float32Array(MEMBRANE_POINTS);

  constructor() {
    for (let i = 0; i < HUE_BUCKETS; i++) {
      const hue = Math.round((i / HUE_BUCKETS) * 360);
      this.glowStamps.push(createRadialStamp(hue, 82, 62));
    }
    this.foodStamp = createRadialStamp(86, 78, 66);
    this.carrionStamp = createRadialStamp(22, 85, 58);
  }

  render(
    ctx: CanvasRenderingContext2D,
    view: RenderView,
    trailStore: TrailStore,
    opts: RenderOptions,
  ): void {
    const { viewportWidth: vw, viewportHeight: vh, camera } = opts;

    // 1. Microscopy outer dark-field backdrop
    const bgGrad = ctx.createRadialGradient(vw * 0.5, vh * 0.5, 40, vw * 0.5, vh * 0.5, Math.max(vw, vh) * 0.78);
    bgGrad.addColorStop(0, '#0a141d');
    bgGrad.addColorStop(1, '#04080d');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, vw, vh);

    ctx.save();
    ctx.translate(vw * 0.5, vh * 0.5);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    this.drawArenaSubstrate(ctx, view, opts);
    this.drawObstacles(ctx, view.obstacles, opts);

    if (opts.trails) {
      this.drawTrails(ctx, view, trailStore);
    }
    if (opts.visionCones) {
      this.drawVisionCones(ctx, view, opts.selectedAgentId);
    }
    if (opts.neuralFocus) {
      this.drawNeuralFocusLines(ctx, view);
    }

    this.drawFood(ctx, view);
    if (view.carrionCount > 0) {
      this.drawCarrion(ctx, view);
    }
    this.drawOrganisms(ctx, view, opts);

    if (opts.energyBars) {
      this.drawEnergyBars(ctx, view, opts.highlightedCladeId);
    }
    if (opts.selectedAgentId !== null) {
      this.drawSelectionReticle(ctx, view, opts.selectedAgentId, opts.animTimeSeconds);
    }

    ctx.restore();
  }

  private drawArenaSubstrate(
    ctx: CanvasRenderingContext2D,
    view: RenderView,
    opts: RenderOptions,
  ): void {
    const { arenaWidth: aw, arenaHeight: ah } = opts;
    const dishGrad = ctx.createRadialGradient(
      aw * 0.5,
      ah * 0.5,
      Math.min(aw, ah) * 0.08,
      aw * 0.5,
      ah * 0.5,
      Math.max(aw, ah) * 0.7,
    );
    dishGrad.addColorStop(0, '#0d1b26');
    dishGrad.addColorStop(1, '#071018');
    ctx.fillStyle = dishGrad;
    ctx.fillRect(0, 0, aw, ah);

    // Subtle spatial reticle grid
    ctx.strokeStyle = 'rgba(130, 185, 210, 0.055)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const step = 128;
    for (let x = step; x < aw; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ah);
    }
    for (let y = step; y < ah; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(aw, y);
    }
    ctx.stroke();

    // Climate Shift thermal tint (uniform or spatial left-to-right gradient)
    const temp = view.environment.temperature;
    const tempGrad = view.environment.temperatureGradient;
    if (Math.abs(tempGrad) > 0.05) {
      const grad = ctx.createLinearGradient(0, 0, aw, 0);
      grad.addColorStop(0, thermalTintColor(clamp(temp - tempGrad, 0, 1)));
      grad.addColorStop(0.5, thermalTintColor(clamp(temp, 0, 1)));
      grad.addColorStop(1, thermalTintColor(clamp(temp + tempGrad, 0, 1)));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, aw, ah);
    } else if (Math.abs(temp - 0.5) > 0.06) {
      ctx.fillStyle = thermalTintColor(temp);
      ctx.fillRect(0, 0, aw, ah);
    }

    // Petri dish perimeter cue (amber tint during famine)
    const isFamine = view.environment.foodRegenMultiplier < 0.5;
    ctx.strokeStyle = isFamine ? 'rgba(235, 165, 62, 0.45)' : 'rgba(116, 200, 224, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, aw, ah);
  }

  private drawObstacles(
    ctx: CanvasRenderingContext2D,
    obstacles: readonly Obstacle[],
    opts: RenderOptions,
  ): void {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      const radius = Math.min(12, o.width * 0.3, o.height * 0.3);
      const isHovered = opts.hoveredObstacleId === o.id;

      ctx.beginPath();
      ctx.roundRect(o.x, o.y, o.width, o.height, radius);
      ctx.fillStyle = isHovered ? 'rgba(110, 42, 46, 0.72)' : 'rgba(26, 44, 58, 0.88)';
      ctx.fill();
      ctx.lineWidth = isHovered ? 2.5 : 1.5;
      ctx.strokeStyle = isHovered ? 'rgba(248, 113, 113, 0.9)' : 'rgba(120, 178, 204, 0.38)';
      ctx.stroke();

      if (o.width > 10 && o.height > 10) {
        ctx.beginPath();
        ctx.roundRect(o.x + 3, o.y + 3, o.width - 6, o.height - 6, Math.max(2, radius - 3));
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(180, 224, 244, 0.1)';
        ctx.stroke();
      }
    }

    if (opts.draftObstacle) {
      const d = opts.draftObstacle;
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.fillStyle = 'rgba(72, 202, 228, 0.16)';
      ctx.strokeStyle = 'rgba(110, 224, 245, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.fillRect(d.x, d.y, d.width, d.height);
      ctx.strokeRect(d.x, d.y, d.width, d.height);
      ctx.restore();
    }
  }

  private drawTrails(
    ctx: CanvasRenderingContext2D,
    view: RenderView,
    trailStore: TrailStore,
  ): void {
    ctx.lineCap = 'round';
    for (let i = 0; i < view.agentCount; i++) {
      const entry = trailStore.getEntry(view.agentId[i]);
      if (!entry || entry.count < 2) continue;

      const hue = cladeHue(view.agentDiet[i], view.agentCladeId[i]);
      const start = entry.count < TRAIL_POINT_COUNT ? 0 : entry.head;
      ctx.strokeStyle = `hsla(${hue}, 78%, 62%, 0.22)`;
      ctx.lineWidth = Math.max(1.2, view.agentSize[i] * 0.26);
      ctx.beginPath();
      for (let p = 0; p < entry.count; p++) {
        const idx = (start + p) % TRAIL_POINT_COUNT;
        if (p === 0) ctx.moveTo(entry.xs[idx], entry.ys[idx]);
        else ctx.lineTo(entry.xs[idx], entry.ys[idx]);
      }
      ctx.lineTo(view.agentX[i], view.agentY[i]);
      ctx.stroke();
    }
  }

  private drawVisionCones(
    ctx: CanvasRenderingContext2D,
    view: RenderView,
    selectedAgentId: number | null,
  ): void {
    for (let i = 0; i < view.agentCount; i++) {
      const isSelected = view.agentId[i] === selectedAgentId;
      const x = view.agentX[i];
      const y = view.agentY[i];
      const heading = view.agentHeading[i];
      const range = view.agentVisionRange[i];
      const hue = cladeHue(view.agentDiet[i], view.agentCladeId[i]);
      const halfArc =
        view.agentDiet[i] === DIET_CARNIVORE ? CARNIVORE_FOV_HALF_ARC : HERBIVORE_FOV_HALF_ARC;

      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, range, heading - halfArc, heading + halfArc);
      ctx.closePath();
      ctx.fillStyle = isSelected
        ? `hsla(${hue}, 82%, 65%, 0.11)`
        : `hsla(${hue}, 75%, 60%, 0.035)`;
      ctx.fill();

      if (isSelected) {
        ctx.strokeStyle = `hsla(${hue}, 85%, 72%, 0.35)`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  private drawNeuralFocusLines(ctx: CanvasRenderingContext2D, view: RenderView): void {
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    for (let i = 0; i < view.agentCount; i++) {
      const kind = view.agentFocusKind[i];
      if (kind === 0) continue;

      if (kind === FOCUS_FOOD) ctx.strokeStyle = 'rgba(202, 238, 108, 0.36)';
      else if (kind === FOCUS_PREDATOR) ctx.strokeStyle = 'rgba(248, 113, 113, 0.48)';
      else if (kind === FOCUS_PREY) ctx.strokeStyle = 'rgba(251, 146, 60, 0.44)';
      else if (kind === FOCUS_CARRION) ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
      else continue;

      ctx.beginPath();
      ctx.moveTo(view.agentX[i], view.agentY[i]);
      ctx.lineTo(view.agentFocusX[i], view.agentFocusY[i]);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFood(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const glowSize = FOOD_RADIUS * 6.5;
    const halfGlow = glowSize * 0.5;
    for (let i = 0; i < view.foodCount; i++) {
      ctx.drawImage(this.foodStamp, view.foodX[i] - halfGlow, view.foodY[i] - halfGlow, glowSize, glowSize);
    }

    ctx.fillStyle = '#c8ef6e';
    ctx.beginPath();
    for (let i = 0; i < view.foodCount; i++) {
      const x = view.foodX[i];
      const y = view.foodY[i];
      ctx.moveTo(x + FOOD_RADIUS, y);
      ctx.arc(x, y, FOOD_RADIUS, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  private drawCarrion(ctx: CanvasRenderingContext2D, view: RenderView): void {
    const glowSize = CARRION_RADIUS * 6.5;
    const halfGlow = glowSize * 0.5;
    for (let i = 0; i < view.carrionCount; i++) {
      const ratio = clamp(
        view.carrionEnergy[i] / Math.max(1, view.carrionMaxEnergy[i]),
        0.18,
        1,
      );
      const r = CARRION_RADIUS * (0.65 + 0.35 * ratio);
      const x = view.carrionX[i];
      const y = view.carrionY[i];

      ctx.globalAlpha = 0.35 + 0.65 * ratio;
      ctx.drawImage(this.carrionStamp, x - halfGlow, y - halfGlow, glowSize, glowSize);

      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 0.95, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r * 0.95, y);
      ctx.closePath();
      ctx.fillStyle = '#fb923c';
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = '#fed7aa';
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawOrganisms(
    ctx: CanvasRenderingContext2D,
    view: RenderView,
    opts: RenderOptions,
  ): void {
    const time = opts.animTimeSeconds;
    const motionAmp = opts.reducedMotion ? 0.015 : 0.085;

    for (let i = 0; i < view.agentCount; i++) {
      const id = view.agentId[i];
      const x = view.agentX[i];
      const y = view.agentY[i];
      const heading = view.agentHeading[i];
      const size = view.agentSize[i];
      const maxE = Math.max(1, view.agentMaxEnergy[i]);
      const energyRatio = clamp(view.agentEnergy[i] / maxE, 0, 1);
      const diet = view.agentDiet[i];
      const cladeId = view.agentCladeId[i];
      const hue = cladeHue(diet, cladeId);
      const bucket = Math.floor((hue / 360) * HUE_BUCKETS) % HUE_BUCKETS;
      const hasSpotlight = opts.highlightedCladeId !== null;
      const isSpotlighted = hasSpotlight && cladeId === opts.highlightedCladeId;
      const baseAlpha = hasSpotlight && !isSpotlighted ? 0.24 : 1;

      // Soft bioluminescent aura via cached radial stamp
      const glowRadius = size * (2.6 + energyRatio * 1.1);
      ctx.globalAlpha = baseAlpha * (0.25 + energyRatio * 0.55);
      ctx.drawImage(
        this.glowStamps[bucket],
        x - glowRadius,
        y - glowRadius,
        glowRadius * 2,
        glowRadius * 2,
      );
      ctx.globalAlpha = baseAlpha;

      const cosH = Math.cos(heading);
      const sinH = Math.sin(heading);

      // Flagella / tail oscillation driven by genetic speed & live speed
      const speedNorm = clamp(view.agentCurrentSpeed[i] / Math.max(30, view.agentSpeed[i]), 0.15, 1.3);
      const tailPhase = time * (5 + view.agentSpeed[i] * 0.045) + id * 1.7;
      const tailLen = size * (0.95 + speedNorm * 0.6);
      const tailWave = opts.reducedMotion ? 0 : Math.sin(tailPhase) * size * (0.28 + speedNorm * 0.2);

      const tailStartX = x - cosH * size * 0.82;
      const tailStartY = y - sinH * size * 0.82;
      const tailMidX = x - cosH * (size + tailLen * 0.5) - sinH * tailWave;
      const tailMidY = y - sinH * (size + tailLen * 0.5) + cosH * tailWave;
      const tailEndX = x - cosH * (size + tailLen) + sinH * tailWave * 0.55;
      const tailEndY = y - sinH * (size + tailLen) - cosH * tailWave * 0.55;

      ctx.beginPath();
      ctx.moveTo(tailStartX, tailStartY);
      ctx.quadraticCurveTo(tailMidX, tailMidY, tailEndX, tailEndY);
      ctx.strokeStyle = `hsla(${hue}, 82%, ${55 + energyRatio * 20}%, ${0.42 + energyRatio * 0.35})`;
      ctx.lineWidth = Math.max(1.1, size * 0.16);
      ctx.stroke();

      // Organic undulating cell membrane
      const phaseOffset = time * (2.2 + speedNorm * 2.0) + id * 1.37;
      for (let p = 0; p < MEMBRANE_POINTS; p++) {
        const theta = (p / MEMBRANE_POINTS) * Math.PI * 2;
        const localAngle = heading + theta;
        const elongation =
          diet === DIET_CARNIVORE
            ? 1 + 0.16 * Math.cos(theta) - 0.08 * Math.sin(theta * 2)
            : 1 + 0.06 * Math.cos(theta);
        const ripple = 1 + motionAmp * Math.sin(theta * 3 + phaseOffset);
        const r = size * elongation * ripple;
        this.membraneX[p] = x + Math.cos(localAngle) * r;
        this.membraneY[p] = y + Math.sin(localAngle) * r;
      }

      ctx.beginPath();
      const firstMidX = 0.5 * (this.membraneX[MEMBRANE_POINTS - 1] + this.membraneX[0]);
      const firstMidY = 0.5 * (this.membraneY[MEMBRANE_POINTS - 1] + this.membraneY[0]);
      ctx.moveTo(firstMidX, firstMidY);
      for (let p = 0; p < MEMBRANE_POINTS; p++) {
        const next = (p + 1) % MEMBRANE_POINTS;
        const midX = 0.5 * (this.membraneX[p] + this.membraneX[next]);
        const midY = 0.5 * (this.membraneY[p] + this.membraneY[next]);
        ctx.quadraticCurveTo(this.membraneX[p], this.membraneY[p], midX, midY);
      }
      ctx.closePath();

      const bodyLight = 36 + energyRatio * 24;
      ctx.fillStyle = `hsla(${hue}, 78%, ${bodyLight}%, 0.72)`;
      ctx.fill();
      ctx.lineWidth = 1.35;
      ctx.strokeStyle = `hsla(${hue}, 90%, ${62 + energyRatio * 20}%, 0.92)`;
      ctx.stroke();

      // Glowing inner nucleus
      const nucR = Math.max(1.6, size * (0.28 + energyRatio * 0.14));
      ctx.beginPath();
      ctx.arc(x + cosH * size * 0.12, y + sinH * size * 0.12, nucR, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${hue}, 95%, ${72 + energyRatio * 18}%, ${0.55 + energyRatio * 0.4})`;
      ctx.fill();

      // Subtle predatory mandibles on carnivores
      if (diet === DIET_CARNIVORE) {
        const jawBase = size * 0.92;
        const jawTip = size * 1.34;
        const spread = 0.44;
        for (const side of [-1, 1]) {
          const baseA = heading + side * spread;
          const tipA = heading + side * 0.14;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(baseA) * jawBase, y + Math.sin(baseA) * jawBase);
          ctx.quadraticCurveTo(
            x + Math.cos(heading + side * 0.34) * size * 1.25,
            y + Math.sin(heading + side * 0.34) * size * 1.25,
            x + Math.cos(tipA) * jawTip,
            y + Math.sin(tipA) * jawTip,
          );
          ctx.strokeStyle = `hsla(${hue}, 92%, 74%, 0.85)`;
          ctx.lineWidth = Math.max(1.1, size * 0.13);
          ctx.stroke();
        }
      }

      if (isSpotlighted) {
        ctx.beginPath();
        ctx.arc(x, y, size + 5, 0, Math.PI * 2);
        ctx.strokeStyle = `hsla(${hue}, 95%, 74%, 0.92)`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawEnergyBars(
    ctx: CanvasRenderingContext2D,
    view: RenderView,
    highlightedCladeId: number | null,
  ): void {
    const hasSpotlight = highlightedCladeId !== null;
    for (let i = 0; i < view.agentCount; i++) {
      ctx.globalAlpha =
        hasSpotlight && view.agentCladeId[i] !== highlightedCladeId ? 0.24 : 1;
      const size = view.agentSize[i];
      const w = Math.max(14, size * 2);
      const h = 2.6;
      const x = view.agentX[i] - w * 0.5;
      const y = view.agentY[i] - size - 7;
      const ratio = clamp(view.agentEnergy[i] / Math.max(1, view.agentMaxEnergy[i]), 0, 1);

      ctx.fillStyle = 'rgba(5, 10, 16, 0.78)';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle =
        ratio > 0.45 ? '#38d399' : ratio > 0.22 ? '#f59e0b' : '#f87171';
      ctx.fillRect(x, y, w * ratio, h);
    }
    ctx.globalAlpha = 1;
  }

  private drawSelectionReticle(
    ctx: CanvasRenderingContext2D,
    view: RenderView,
    selectedId: number,
    animTimeSeconds: number,
  ): void {
    for (let i = 0; i < view.agentCount; i++) {
      if (view.agentId[i] !== selectedId) continue;

      const x = view.agentX[i];
      const y = view.agentY[i];
      const r = view.agentSize[i] + 8 + Math.sin(animTimeSeconds * 3.5) * 1.2;

      ctx.save();
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();

      // Four crisp reticle ticks
      ctx.beginPath();
      for (let t = 0; t < 4; t++) {
        const a = (t * Math.PI) / 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        ctx.moveTo(x + c * (r - 2), y + s * (r - 2));
        ctx.lineTo(x + c * (r + 5), y + s * (r + 5));
      }
      ctx.stroke();
      ctx.restore();
      return;
    }
  }
}
