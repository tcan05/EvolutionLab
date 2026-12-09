import {
  TRAIT_BOUNDS,
  TRAIT_NAMES,
  type TelemetrySample,
  type TraitDistribution,
  type TraitName,
} from './types.ts';

export interface TelemetrySource {
  tick: number;
  agentCount: number;
  herbivoreCount: number;
  carnivoreCount: number;
  foodCount: number;
  birthsSinceLastSample: number;
  deathsSinceLastSample: number;
  meanGeneration: number;
  activeCladeCount: number;
  binCount: number;
  traitArrays: Record<TraitName, Float32Array>;
}

export function buildTelemetrySample(src: TelemetrySource): TelemetrySample {
  const { agentCount, binCount, traitArrays } = src;
  const traits = {} as Record<TraitName, TraitDistribution>;
  for (let i = 0; i < TRAIT_NAMES.length; i++) {
    const key = TRAIT_NAMES[i];
    const bounds = TRAIT_BOUNDS[key];
    traits[key] = computeTraitDistribution(
      traitArrays[key],
      agentCount,
      bounds.min,
      bounds.max,
      binCount,
    );
  }

  return {
    tick: src.tick,
    totalAgents: agentCount,
    herbivoreCount: src.herbivoreCount,
    carnivoreCount: src.carnivoreCount,
    foodCount: src.foodCount,
    birthsSinceLastSample: src.birthsSinceLastSample,
    deathsSinceLastSample: src.deathsSinceLastSample,
    meanGeneration: src.meanGeneration,
    activeCladeCount: src.activeCladeCount,
    traits,
  };
}

export function computeTraitDistribution(
  values: Float32Array,
  activeCount: number,
  boundMin: number,
  boundMax: number,
  binCount: number,
): TraitDistribution {
  const bins = new Array<number>(binCount).fill(0);
  if (activeCount === 0) {
    return { min: 0, max: 0, mean: 0, stdDev: 0, bins };
  }

  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  const span = boundMax - boundMin;
  const invSpan = span > 0 ? 1 / span : 0;

  for (let i = 0; i < activeCount; i++) {
    const v = values[i];
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;

    const norm = (v - boundMin) * invSpan;
    let bin = Math.floor(norm * binCount);
    if (bin < 0) bin = 0;
    else if (bin >= binCount) bin = binCount - 1;
    bins[bin]++;
  }

  const mean = sum / activeCount;
  let sqDiffSum = 0;
  for (let i = 0; i < activeCount; i++) {
    const d = values[i] - mean;
    sqDiffSum += d * d;
  }

  return {
    min,
    max,
    mean,
    stdDev: Math.sqrt(sqDiffSum / activeCount),
    bins,
  };
}

/**
 * Fixed-capacity ring buffer preserving chronological TelemetrySample history.
 */
export class TelemetryBuffer {
  private readonly capacity: number;
  private readonly items: Array<TelemetrySample | undefined>;
  private head = 0;
  private count = 0;

  constructor(maxSamples: number) {
    this.capacity = Math.max(1, maxSamples);
    this.items = new Array<TelemetrySample | undefined>(this.capacity);
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
    this.items.fill(undefined);
  }

  push(sample: TelemetrySample): void {
    this.items[this.head] = sample;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) {
      this.count++;
    }
  }

  getLatest(): TelemetrySample | null {
    if (this.count === 0) return null;
    const idx = (this.head - 1 + this.capacity) % this.capacity;
    return this.items[idx] ?? null;
  }

  getAll(): TelemetrySample[] {
    const result: TelemetrySample[] = [];
    const start = this.count < this.capacity ? 0 : this.head;
    for (let i = 0; i < this.count; i++) {
      const item = this.items[(start + i) % this.capacity];
      if (item) {
        result.push(item);
      }
    }
    return result;
  }

  exportState(): TelemetrySample[] {
    return this.getAll();
  }

  importState(samples: readonly TelemetrySample[]): void {
    this.clear();
    const start = Math.max(0, samples.length - this.capacity);
    for (let i = start; i < samples.length; i++) {
      this.push(samples[i]);
    }
  }
}
