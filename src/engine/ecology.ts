import type { AgentPool } from './agent-pool.ts';
import { computeEffectiveMaxSpeed, computeFoodIntakeMultiplier } from './genetics.ts';
import type { ResourcePool } from './resource-pool.ts';
import type { SpatialHashGrid } from './spatial-grid.ts';
import {
  CARRION_RADIUS,
  DIET_CARNIVORE,
  DIET_HERBIVORE,
  FOOD_RADIUS,
  TRAIT_BOUNDS,
  type Obstacle,
} from './types.ts';

export interface EcologyContext {
  readonly agents: AgentPool;
  readonly agentGrid: SpatialHashGrid;
  readonly resources: ResourcePool;
  readonly obstacles: readonly Obstacle[];
  readonly queryScratch: Int32Array;
  readonly allowCarnivoreCannibalism: boolean;
  readonly predationTransferEfficiency: number;
  readonly attackCooldownSeconds: number;
  readonly carrionEnabled: boolean;
}

export function processFeedingStep(ctx: EcologyContext): void {
  const { agents: a, resources: r, queryScratch } = ctx;
  for (let i = 0; i < a.count; i++) {
    if (a.energy[i] <= 0 || a.energy[i] >= a.maxEnergy[i]) continue;

    const ax = a.x[i];
    const ay = a.y[i];
    const intakeMult = computeFoodIntakeMultiplier(a.energyEfficiency[i]);

    if (a.diet[i] === DIET_HERBIVORE) {
      const reach = a.size[i] + FOOD_RADIUS;
      const reachSq = reach * reach;
      const hits = r.foodGrid.queryRadiusInto(ax, ay, reach + 1, r.foodX, r.foodY, queryScratch);
      for (let k = 0; k < hits; k++) {
        const fi = queryScratch[k];
        if (r.foodEnergy[fi] <= 0) continue;
        const dx = r.foodX[fi] - ax;
        const dy = r.foodY[fi] - ay;
        if (dx * dx + dy * dy <= reachSq) {
          a.energy[i] = Math.min(a.maxEnergy[i], a.energy[i] + r.foodEnergy[fi] * intakeMult);
          r.foodEnergy[fi] = 0;
          if (a.energy[i] >= a.maxEnergy[i]) break;
        }
      }
    } else if (r.carrionCount > 0) {
      const reach = a.size[i] + CARRION_RADIUS;
      const reachSq = reach * reach;
      const hits = r.carrionGrid.queryRadiusInto(
        ax,
        ay,
        reach + 1,
        r.carrionX,
        r.carrionY,
        queryScratch,
      );
      for (let k = 0; k < hits; k++) {
        const ci = queryScratch[k];
        if (r.carrionEnergy[ci] <= 0) continue;
        const dx = r.carrionX[ci] - ax;
        const dy = r.carrionY[ci] - ay;
        if (dx * dx + dy * dy <= reachSq) {
          const needed = a.maxEnergy[i] - a.energy[i];
          const available = r.carrionEnergy[ci] * intakeMult;
          if (available <= needed) {
            a.energy[i] += available;
            r.carrionEnergy[ci] = 0;
          } else {
            a.energy[i] = a.maxEnergy[i];
            r.carrionEnergy[ci] = Math.max(0, r.carrionEnergy[ci] - needed / intakeMult);
            break;
          }
        }
      }
    }
  }
}

export function processPredationStep(ctx: EcologyContext, preTickCount: number): void {
  const { agents: a, agentGrid, resources: r, queryScratch } = ctx;
  const maxRadius = TRAIT_BOUNDS.size.max;

  for (let i = 0; i < preTickCount; i++) {
    if (a.energy[i] <= 0 || a.diet[i] !== DIET_CARNIVORE || a.attackCooldown[i] > 0) continue;

    const ax = a.x[i];
    const ay = a.y[i];
    const sizeA = a.size[i];
    const speedA = a.currentSpeed[i];
    const effMax = computeEffectiveMaxSpeed(a.speed[i], a.energyEfficiency[i]);
    const isLunging = speedA > effMax * 1.05;
    const hits = agentGrid.queryRadiusInto(
      ax,
      ay,
      sizeA + maxRadius + 2,
      a.x,
      a.y,
      queryScratch,
    );

    for (let k = 0; k < hits; k++) {
      const prey = queryScratch[k];
      if (prey === i || a.energy[prey] <= 0) continue;
      if (a.diet[prey] === DIET_CARNIVORE && !ctx.allowCarnivoreCannibalism) continue;

      const reach = sizeA + a.size[prey];
      const dx = a.x[prey] - ax;
      const dy = a.y[prey] - ay;
      if (dx * dx + dy * dy > reach * reach) continue;

      const preySize = a.size[prey];
      const hasEdge =
        sizeA >= preySize * 0.65 ||
        speedA > a.currentSpeed[prey] * 1.02 ||
        (isLunging && sizeA >= preySize * 0.5);
      if (!hasEdge) continue;

      const preyEnergy = a.energy[prey];
      const gained = preyEnergy * ctx.predationTransferEfficiency;
      a.energy[i] = Math.min(a.maxEnergy[i], a.energy[i] + gained);
      if (ctx.carrionEnabled) {
        const scrap = preyEnergy * (1 - ctx.predationTransferEfficiency) * 0.5;
        if (scrap >= 8) {
          r.spawnCarrion(a.x[prey], a.y[prey], scrap, ctx.obstacles);
        }
      }
      a.killedByPredator[prey] = 1;
      a.energy[prey] = 0;
      a.attackCooldown[i] = ctx.attackCooldownSeconds;
      break;
    }
  }
}
