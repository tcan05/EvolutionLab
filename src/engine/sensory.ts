import type { AgentPool } from './agent-pool.ts';
import { computeLocalTemperature, computeThermalStress } from './genetics.ts';
import { clamp, hasLineOfSight, normalizeAngleDelta } from './geometry.ts';
import type { SpatialHashGrid } from './spatial-grid.ts';
import {
  DIET_CARNIVORE,
  DIET_HERBIVORE,
  FOCUS_FOOD,
  FOCUS_NONE,
  FOCUS_PREDATOR,
  FOCUS_PREY,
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
  readonly obstacles: readonly Obstacle[];
  readonly arenaWidth: number;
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

export function populateSensoryInputs(i: number, ctx: SensoryContext): void {
  const { agents: a, nnInputs, obstacles, queryScratch } = ctx;
  const ax = a.x[i];
  const ay = a.y[i];
  const heading = a.heading[i];
  const vision = a.visionRange[i];
  const visionSq = vision * vision;
  const diet = a.diet[i];

  nnInputs.fill(0);
  let bestFoodIdx = -1;

  if (diet === DIET_HERBIVORE && ctx.foodCount > 0) {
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
      const dx = ctx.foodX[fi] - ax;
      const dy = ctx.foodY[fi] - ay;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq && hasLineOfSight(ax, ay, ctx.foodX[fi], ctx.foodY[fi], obstacles)) {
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
    if (!hasLineOfSight(ax, ay, ox, oy, obstacles)) continue;

    const otherDiet = a.diet[other];
    const isPredator =
      diet === DIET_HERBIVORE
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
    writeTargetInput(
      nnInputs,
      4,
      ax,
      ay,
      heading,
      vision,
      a.x[bestTargetIdx],
      a.y[bestTargetIdx],
      bestTargetDistSq,
    );
  }

  nnInputs[6] = clamp(a.energy[i] / a.maxEnergy[i], 0, 1);
  const localTemp = computeLocalTemperature(
    ax,
    ctx.arenaWidth,
    ctx.temperature,
    ctx.temperatureGradient,
  );
  nnInputs[7] = computeThermalStress(a.size[i], localTemp);

  if (bestPredIdx !== -1) {
    a.focusKind[i] = FOCUS_PREDATOR;
    a.focusX[i] = a.x[bestPredIdx];
    a.focusY[i] = a.y[bestPredIdx];
  } else if (diet === DIET_HERBIVORE && bestFoodIdx !== -1) {
    a.focusKind[i] = FOCUS_FOOD;
    a.focusX[i] = ctx.foodX[bestFoodIdx];
    a.focusY[i] = ctx.foodY[bestFoodIdx];
  } else if (diet === DIET_CARNIVORE && bestTargetIdx !== -1) {
    a.focusKind[i] = FOCUS_PREY;
    a.focusX[i] = a.x[bestTargetIdx];
    a.focusY[i] = a.y[bestTargetIdx];
  } else {
    a.focusKind[i] = FOCUS_NONE;
    a.focusX[i] = 0;
    a.focusY[i] = 0;
  }
}
