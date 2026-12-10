import { clamp, clampToArena, pointInsideObstacle, type MutablePoint } from './geometry.ts';
import type { SeededRng } from './prng.ts';
import { SpatialHashGrid } from './spatial-grid.ts';
import {
  CARRION_RADIUS,
  FOOD_RADIUS,
  type FoodPatch,
  type Obstacle,
  type SerializedCarrion,
  type SerializedFood,
} from './types.ts';

/**
 * Manages dense SoA buffers and spatial grids for plant food pellets and decaying carrion.
 */
export class ResourcePool {
  readonly maxFood: number;
  readonly maxCarrion: number;
  readonly arenaWidth: number;
  readonly arenaHeight: number;

  foodCount = 0;
  readonly foodX: Float32Array;
  readonly foodY: Float32Array;
  readonly foodEnergy: Float32Array;
  readonly foodGrid: SpatialHashGrid;

  carrionCount = 0;
  readonly carrionX: Float32Array;
  readonly carrionY: Float32Array;
  readonly carrionEnergy: Float32Array;
  readonly carrionMaxEnergy: Float32Array;
  readonly carrionGrid: SpatialHashGrid;

  foodPatches: FoodPatch[] = [];
  foodRegenAccumulator = 0;
  private readonly posScratch: MutablePoint = { x: 0, y: 0 };

  constructor(
    arenaWidth: number,
    arenaHeight: number,
    cellSize: number,
    maxFood: number,
    maxCarrion: number,
  ) {
    this.arenaWidth = arenaWidth;
    this.arenaHeight = arenaHeight;
    this.maxFood = maxFood;
    this.maxCarrion = maxCarrion;

    this.foodX = new Float32Array(maxFood);
    this.foodY = new Float32Array(maxFood);
    this.foodEnergy = new Float32Array(maxFood);
    this.foodGrid = new SpatialHashGrid(arenaWidth, arenaHeight, cellSize, maxFood);

    this.carrionX = new Float32Array(maxCarrion);
    this.carrionY = new Float32Array(maxCarrion);
    this.carrionEnergy = new Float32Array(maxCarrion);
    this.carrionMaxEnergy = new Float32Array(maxCarrion);
    this.carrionGrid = new SpatialHashGrid(arenaWidth, arenaHeight, cellSize, maxCarrion);
  }

  clear(): void {
    this.foodCount = 0;
    this.carrionCount = 0;
    this.foodPatches = [];
    this.foodRegenAccumulator = 0;
    this.foodGrid.clear();
    this.carrionGrid.clear();
  }

  initFoodPatches(rng: SeededRng, patchCount: number): void {
    this.foodPatches = [];
    const patchRadius = Math.min(this.arenaWidth, this.arenaHeight) * 0.14;
    const margin = Math.min(
      patchRadius * 0.5,
      this.arenaWidth * 0.25,
      this.arenaHeight * 0.25,
    );
    for (let i = 0; i < patchCount; i++) {
      this.foodPatches.push({
        x: rng.nextRange(margin, Math.max(margin + 1, this.arenaWidth - margin)),
        y: rng.nextRange(margin, Math.max(margin + 1, this.arenaHeight - margin)),
        radius: patchRadius,
      });
    }
  }

  spawnFood(x: number, y: number, energy: number, obstacles: readonly Obstacle[]): boolean {
    if (this.foodCount >= this.maxFood) return false;
    this.posScratch.x = x;
    this.posScratch.y = y;
    clampToArena(this.posScratch, FOOD_RADIUS, this.arenaWidth, this.arenaHeight);
    if (this.isPointInObstacle(this.posScratch.x, this.posScratch.y, FOOD_RADIUS + 1, obstacles)) {
      return false;
    }
    const idx = this.foodCount++;
    this.foodX[idx] = this.posScratch.x;
    this.foodY[idx] = this.posScratch.y;
    this.foodEnergy[idx] = energy;
    return true;
  }

  trySpawnRandomFood(
    rng: SeededRng,
    foodPatchiness: number,
    foodGradient: number,
    foodEnergy: number,
    obstacles: readonly Obstacle[],
  ): boolean {
    if (this.foodCount >= this.maxFood) return false;

    for (let attempt = 0; attempt < 12; attempt++) {
      let fx: number;
      let fy: number;
      if (foodGradient === 0 && this.foodPatches.length > 0 && rng.next() < foodPatchiness) {
        const patch = this.foodPatches[rng.nextInt(0, this.foodPatches.length)];
        fx = patch.x + rng.nextGaussian() * patch.radius * 0.5;
        fy = patch.y + rng.nextGaussian() * patch.radius * 0.5;
      } else {
        if (foodGradient !== 0) {
          const rightProb = clamp(0.5 + foodGradient * 0.45, 0.05, 0.95);
          const half = this.arenaWidth * 0.5;
          fx =
            rng.next() < rightProb
              ? rng.nextRange(half, this.arenaWidth - FOOD_RADIUS)
              : rng.nextRange(FOOD_RADIUS, half);
        } else {
          fx = rng.nextRange(FOOD_RADIUS, this.arenaWidth - FOOD_RADIUS);
        }
        fy = rng.nextRange(FOOD_RADIUS, this.arenaHeight - FOOD_RADIUS);
      }
      if (this.spawnFood(fx, fy, foodEnergy, obstacles)) return true;
    }
    return false;
  }

  regenerateFood(
    dt: number,
    baseRegenPerSecond: number,
    regenMultiplier: number,
    rng: SeededRng,
    foodPatchiness: number,
    foodGradient: number,
    foodEnergy: number,
    obstacles: readonly Obstacle[],
  ): void {
    this.foodRegenAccumulator += baseRegenPerSecond * regenMultiplier * dt;
    const toSpawn = Math.floor(this.foodRegenAccumulator);
    if (toSpawn <= 0) return;
    this.foodRegenAccumulator -= toSpawn;
    for (let i = 0; i < toSpawn && this.foodCount < this.maxFood; i++) {
      this.trySpawnRandomFood(rng, foodPatchiness, foodGradient, foodEnergy, obstacles);
    }
  }

  spawnCarrion(
    x: number,
    y: number,
    energy: number,
    obstacles: readonly Obstacle[],
  ): boolean {
    if (this.carrionCount >= this.maxCarrion || energy <= 0) return false;
    this.posScratch.x = x;
    this.posScratch.y = y;
    clampToArena(this.posScratch, CARRION_RADIUS, this.arenaWidth, this.arenaHeight);
    if (this.isPointInObstacle(this.posScratch.x, this.posScratch.y, CARRION_RADIUS + 1, obstacles)) {
      return false;
    }
    const idx = this.carrionCount++;
    this.carrionX[idx] = this.posScratch.x;
    this.carrionY[idx] = this.posScratch.y;
    this.carrionEnergy[idx] = energy;
    this.carrionMaxEnergy[idx] = energy;
    return true;
  }

  rebuildFoodGrid(): void {
    this.foodGrid.clear();
    for (let i = 0; i < this.foodCount; i++) {
      this.foodGrid.insert(i, this.foodX[i], this.foodY[i]);
    }
  }

  rebuildCarrionGrid(): void {
    this.carrionGrid.clear();
    for (let i = 0; i < this.carrionCount; i++) {
      this.carrionGrid.insert(i, this.carrionX[i], this.carrionY[i]);
    }
  }

  compactDeadFood(): void {
    for (let i = this.foodCount - 1; i >= 0; i--) {
      if (this.foodEnergy[i] > 0) continue;
      const last = --this.foodCount;
      if (i !== last) {
        this.foodX[i] = this.foodX[last];
        this.foodY[i] = this.foodY[last];
        this.foodEnergy[i] = this.foodEnergy[last];
      }
    }
  }

  compactDeadCarrion(): void {
    for (let i = this.carrionCount - 1; i >= 0; i--) {
      if (this.carrionEnergy[i] > 0) continue;
      const last = --this.carrionCount;
      if (i !== last) {
        this.carrionX[i] = this.carrionX[last];
        this.carrionY[i] = this.carrionY[last];
        this.carrionEnergy[i] = this.carrionEnergy[last];
        this.carrionMaxEnergy[i] = this.carrionMaxEnergy[last];
      }
    }
  }

  decayAndCompactCarrion(dt: number, decayPerSecond: number): void {
    const drain = decayPerSecond * dt;
    for (let i = this.carrionCount - 1; i >= 0; i--) {
      this.carrionEnergy[i] -= drain;
      if (this.carrionEnergy[i] > 0) continue;
      const last = --this.carrionCount;
      if (i !== last) {
        this.carrionX[i] = this.carrionX[last];
        this.carrionY[i] = this.carrionY[last];
        this.carrionEnergy[i] = this.carrionEnergy[last];
        this.carrionMaxEnergy[i] = this.carrionMaxEnergy[last];
      }
    }
  }

  serializeFood(): SerializedFood[] {
    const foods: SerializedFood[] = [];
    for (let i = 0; i < this.foodCount; i++) {
      foods.push({ x: this.foodX[i], y: this.foodY[i], energy: this.foodEnergy[i] });
    }
    return foods;
  }

  deserializeFood(foods: readonly SerializedFood[]): void {
    this.foodCount = Math.min(foods.length, this.maxFood);
    for (let i = 0; i < this.foodCount; i++) {
      this.foodX[i] = foods[i].x;
      this.foodY[i] = foods[i].y;
      this.foodEnergy[i] = foods[i].energy;
    }
  }

  serializeCarrion(): SerializedCarrion[] {
    const carrions: SerializedCarrion[] = [];
    for (let i = 0; i < this.carrionCount; i++) {
      carrions.push({
        x: this.carrionX[i],
        y: this.carrionY[i],
        energy: this.carrionEnergy[i],
        maxEnergy: this.carrionMaxEnergy[i],
      });
    }
    return carrions;
  }

  deserializeCarrion(carrions: readonly SerializedCarrion[]): void {
    this.carrionCount = Math.min(carrions.length, this.maxCarrion);
    for (let i = 0; i < this.carrionCount; i++) {
      this.carrionX[i] = carrions[i].x;
      this.carrionY[i] = carrions[i].y;
      this.carrionEnergy[i] = carrions[i].energy;
      this.carrionMaxEnergy[i] = carrions[i].maxEnergy;
    }
  }

  private isPointInObstacle(
    x: number,
    y: number,
    margin: number,
    obstacles: readonly Obstacle[],
  ): boolean {
    for (let i = 0; i < obstacles.length; i++) {
      if (pointInsideObstacle(x, y, obstacles[i], margin)) {
        return true;
      }
    }
    return false;
  }
}
