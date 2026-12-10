import type { AgentPool } from './agent-pool.ts';
import {
  computeEffectiveMaxSpeed,
  computeLocalTemperature,
  computeThermalStress,
} from './genetics.ts';
import {
  clamp,
  computeForwardWallProximity,
  hasLineOfSight,
  normalizeAngleDelta,
} from './geometry.ts';
import type { SpatialHashGrid } from './spatial-grid.ts';
import {
  CARNIVORE_FOV_HALF_ARC,
  DIET_CARNIVORE,
  DIET_HERBIVORE,
  FOCUS_CARRION,
  FOCUS_FOOD,
  FOCUS_NONE,
  FOCUS_PREDATOR,
  FOCUS_PREY,
  HERBIVORE_FOV_HALF_ARC,
  type Obstacle,
} from './types.ts';

export interface SensoryContext {
  readonly agents: AgentPool;
  readonly agentGrid: SpatialHashGrid;
  readonly foodCount: number;
  readonly foodX: Float32Array;
  readonly foodY: Float32Array;
  readonly foodEnergy: Float32Array;
  readonly foodGrid: SpatialHashGrid;
  readonly carrionCount: number;
  readonly carrionX: Float32Array;
  readonly carrionY: Float32Array;
  readonly carrionEnergy: Float32Array;
  readonly carrionGrid: SpatialHashGrid;
  readonly obstacles: readonly Obstacle[];
  readonly arenaWidth: number;
  readonly arenaHeight: number;
  readonly temperature: number;
  readonly temperatureGradient: number;
  readonly allowCarnivoreCannibalism: boolean;
  readonly queryScratch: Int32Array;
  readonly nnInputs: Float32Array;
}

function writeTargetInput(
  inputs: Float32Array,
  slot: number,
  ax: number,
  ay: number,
  heading: number,
  vision: number,
  tx: number,
  ty: number,
  distSq: number,
): void {
  const angle = Math.atan2(ty - ay, tx - ax);
  inputs[slot] = normalizeAngleDelta(angle - heading) / Math.PI;
  inputs[slot + 1] = 1 - Math.sqrt(distSq) / vision;
}

function isWithinFov(
  ax: number,
  ay: number,
  heading: number,
  tx: number,
  ty: number,
  dSq: number,
  fovHalfArc: number,
  closeSenseSq: number,
): boolean {
  if (dSq <= closeSenseSq) return true;
  const relAngle = normalizeAngleDelta(Math.atan2(ty - ay, tx - ax) - heading);
  return Math.abs(relAngle) <= fovHalfArc;
}

export function populateSensoryInputs(i: number, ctx: SensoryContext): void {
  const { agents: a, nnInputs, obstacles, queryScratch } = ctx;
  const ax = a.x[i];
  const ay = a.y[i];
  const heading = a.heading[i];
  const vision = a.visionRange[i];
  const visionSq = vision * vision;
  const diet = a.diet[i];
  const isCarnivore = diet === DIET_CARNIVORE;
  const fovHalfArc = isCarnivore ? CARNIVORE_FOV_HALF_ARC : HERBIVORE_FOV_HALF_ARC;
  const closeSenseSq = a.size[i] * 2.2 * (a.size[i] * 2.2);

  nnInputs.fill(0);
  let bestFoodIdx = -1;
  let bestCarrionIdx = -1;

  if (!isCarnivore && ctx.foodCount > 0) {
    const fHits = ctx.foodGrid.queryRadiusInto(
      ax,
      ay,
      vision,
      ctx.foodX,
      ctx.foodY,
      queryScratch,
    );
    let bestDistSq = visionSq;
    for (let k = 0; k < fHits; k++) {
      const fi = queryScratch[k];
      if (ctx.foodEnergy[fi] <= 0) continue;
      const fx = ctx.foodX[fi];
      const fy = ctx.foodY[fi];
      const dSq = (fx - ax) * (fx - ax) + (fy - ay) * (fy - ay);
      if (
        dSq < bestDistSq &&
        isWithinFov(ax, ay, heading, fx, fy, dSq, fovHalfArc, closeSenseSq) &&
        hasLineOfSight(ax, ay, fx, fy, obstacles)
      ) {
        bestDistSq = dSq;
        bestFoodIdx = fi;
      }
    }
    if (bestFoodIdx !== -1) {
      writeTargetInput(
        nnInputs,
        0,
        ax,
        ay,
        heading,
        vision,
        ctx.foodX[bestFoodIdx],
        ctx.foodY[bestFoodIdx],
        bestDistSq,
      );
    }
  } else if (isCarnivore && ctx.carrionCount > 0) {
    const cHits = ctx.carrionGrid.queryRadiusInto(
      ax,
      ay,
      vision,
      ctx.carrionX,
      ctx.carrionY,
      queryScratch,
    );
    let bestDistSq = visionSq;
    for (let k = 0; k < cHits; k++) {
      const ci = queryScratch[k];
      if (ctx.carrionEnergy[ci] <= 0) continue;
      const cx = ctx.carrionX[ci];
      const cy = ctx.carrionY[ci];
      const dSq = (cx - ax) * (cx - ax) + (cy - ay) * (cy - ay);
      if (
        dSq < bestDistSq &&
        isWithinFov(ax, ay, heading, cx, cy, dSq, fovHalfArc, closeSenseSq) &&
        hasLineOfSight(ax, ay, cx, cy, obstacles)
      ) {
        bestDistSq = dSq;
        bestCarrionIdx = ci;
      }
    }
    if (bestCarrionIdx !== -1) {
      writeTargetInput(
        nnInputs,
        0,
        ax,
        ay,
        heading,
        vision,
        ctx.carrionX[bestCarrionIdx],
        ctx.carrionY[bestCarrionIdx],
        bestDistSq,
      );
    }
  }

  const aHits = ctx.agentGrid.queryRadiusInto(ax, ay, vision, a.x, a.y, queryScratch);
  let bestPredDistSq = visionSq;
  let bestPredIdx = -1;
  let bestTargetDistSq = visionSq;
  let bestTargetIdx = -1;

  for (let k = 0; k < aHits; k++) {
    const other = queryScratch[k];
    if (other === i || a.energy[other] <= 0) continue;
    const ox = a.x[other];
    const oy = a.y[other];
    const dSq = (ox - ax) * (ox - ax) + (oy - ay) * (oy - ay);
    if (dSq >= bestPredDistSq && dSq >= bestTargetDistSq) continue;
    if (!isWithinFov(ax, ay, heading, ox, oy, dSq, fovHalfArc, closeSenseSq)) continue;
    if (!hasLineOfSight(ax, ay, ox, oy, obstacles)) continue;

    const otherDiet = a.diet[other];
    const isPredator =
      !isCarnivore
        ? otherDiet === DIET_CARNIVORE
        : ctx.allowCarnivoreCannibalism && otherDiet === DIET_CARNIVORE;
    const isTarget = otherDiet === DIET_HERBIVORE;

    if (isPredator && dSq < bestPredDistSq) {
      bestPredDistSq = dSq;
      bestPredIdx = other;
    } else if (isTarget && dSq < bestTargetDistSq) {
      bestTargetDistSq = dSq;
      bestTargetIdx = other;
    }
  }

  if (bestPredIdx !== -1) {
    writeTargetInput(
      nnInputs,
      2,
      ax,
      ay,
      heading,
      vision,
      a.x[bestPredIdx],
      a.y[bestPredIdx],
      bestPredDistSq,
    );
  }
  if (bestTargetIdx !== -1) {
    let targetX = a.x[bestTargetIdx];
    let targetY = a.y[bestTargetIdx];
    if (isCarnivore) {
      // Velocity-lead intercept point for active hunters
      const dist = Math.sqrt(bestTargetDistSq);
      const myEffSpeed = Math.max(40, computeEffectiveMaxSpeed(a.speed[i], a.energyEfficiency[i]));
      const leadT = clamp(dist / (myEffSpeed * 1.15), 0, 0.45);
      targetX += Math.cos(a.heading[bestTargetIdx]) * a.currentSpeed[bestTargetIdx] * leadT;
      targetY += Math.sin(a.heading[bestTargetIdx]) * a.currentSpeed[bestTargetIdx] * leadT;
      nnInputs[6] = clamp((a.size[i] - a.size[bestTargetIdx] * 0.65) / 14, -1, 1);
    } else {
      nnInputs[6] = clamp((a.size[bestTargetIdx] - a.size[i]) / 16, -1, 1);
    }
    writeTargetInput(
      nnInputs,
      4,
      ax,
      ay,
      heading,
      vision,
      targetX,
      targetY,
      bestTargetDistSq,
    );
  }

  nnInputs[7] = clamp(a.energy[i] / a.maxEnergy[i], 0, 1);
  const localTemp = computeLocalTemperature(
    ax,
    ctx.arenaWidth,
    ctx.temperature,
    ctx.temperatureGradient,
  );
  nnInputs[8] = computeThermalStress(a.size[i], localTemp);
  nnInputs[9] = computeForwardWallProximity(
    ax,
    ay,
    heading,
    Math.min(vision, 120),
    obstacles,
    ctx.arenaWidth,
    ctx.arenaHeight,
  );
  nnInputs[10] = a.mem0[i];
  nnInputs[11] = a.mem1[i];

  if (bestPredIdx !== -1) {
    a.focusKind[i] = FOCUS_PREDATOR;
    a.focusX[i] = a.x[bestPredIdx];
    a.focusY[i] = a.y[bestPredIdx];
  } else if (!isCarnivore && bestFoodIdx !== -1) {
    a.focusKind[i] = FOCUS_FOOD;
    a.focusX[i] = ctx.foodX[bestFoodIdx];
    a.focusY[i] = ctx.foodY[bestFoodIdx];
  } else if (isCarnivore && bestTargetIdx !== -1) {
    a.focusKind[i] = FOCUS_PREY;
    a.focusX[i] = a.x[bestTargetIdx];
    a.focusY[i] = a.y[bestTargetIdx];
  } else if (isCarnivore && bestCarrionIdx !== -1) {
    a.focusKind[i] = FOCUS_CARRION;
    a.focusX[i] = ctx.carrionX[bestCarrionIdx];
    a.focusY[i] = ctx.carrionY[bestCarrionIdx];
  } else {
    a.focusKind[i] = FOCUS_NONE;
    a.focusX[i] = 0;
    a.focusY[i] = 0;
  }
}
