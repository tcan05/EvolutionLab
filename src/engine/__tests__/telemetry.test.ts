import { describe, expect, it } from 'vitest';
import { TelemetryBuffer, computeTraitDistribution } from '../telemetry.ts';
import { DIET_CARNIVORE, DIET_HERBIVORE, TRAIT_BOUNDS, TRAIT_NAMES, type TelemetrySample } from '../types.ts';

function makeDummySample(tick: number): TelemetrySample {
  const dist = { min: 0, max: 0, mean: 0, stdDev: 0, bins: [0, 0, 0, 0] };
  return {
    tick,
    totalAgents: 10,
    herbivoreCount: 8,
    carnivoreCount: 2,
    foodCount: 40,
    birthsSinceLastSample: 1,
    deathsSinceLastSample: 0,
    meanGeneration: 1.5,
    activeCladeCount: 2,
    traits: {
      speed: dist,
      size: dist,
      visionRange: dist,
      energyEfficiency: dist,
      mutationRate: dist,
      mutationStrength: dist,
    },
  };
}

describe('TelemetryBuffer', () => {
  it('stores samples in chronological order and caps capacity via ring buffer overwrite', () => {
    const buffer = new TelemetryBuffer(3);
    expect(buffer.getLatest()).toBeNull();
    expect(buffer.getAll()).toEqual([]);

    for (let i = 1; i <= 5; i++) {
      buffer.push(makeDummySample(i * 30));
    }

    const all = buffer.getAll();
    expect(all.map((s) => s.tick)).toEqual([90, 120, 150]);
    expect(buffer.getLatest()?.tick).toBe(150);
  });

  it('computes accurate trait distribution stats and histogram bins', () => {
    const speeds = new Float32Array([30, 125, 220, 999]); // only first 3 active
    const dist = computeTraitDistribution(speeds, 3, TRAIT_BOUNDS.speed.min, TRAIT_BOUNDS.speed.max, 5);

    expect(dist.min).toBe(30);
    expect(dist.max).toBe(220);
    const mean = (30 + 125 + 220) / 3;
    expect(dist.mean).toBeCloseTo(mean, 5);
    const expectedStd = Math.sqrt(((30 - mean) ** 2 + (125 - mean) ** 2 + (220 - mean) ** 2) / 3);
    expect(dist.stdDev).toBeCloseTo(expectedStd, 5);
    expect(dist.bins).toHaveLength(5);
    expect(dist.bins.reduce((acc, v) => acc + v, 0)).toBe(3);
    expect(dist.bins[0]).toBe(1);
    expect(dist.bins[4]).toBe(1);

    const empty = computeTraitDistribution(speeds, 0, 0, 100, 4);
    expect(empty).toEqual({ min: 0, max: 0, mean: 0, stdDev: 0, bins: [0, 0, 0, 0] });
  });

  it('round-trips ring buffer state cleanly across import/export', () => {
    const buffer = new TelemetryBuffer(4);
    buffer.push(makeDummySample(10));
    buffer.push(makeDummySample(20));
    buffer.push(makeDummySample(30));
    buffer.push(makeDummySample(40));
    buffer.push(makeDummySample(50));

    const exported = buffer.exportState();
    const restored = new TelemetryBuffer(4);
    restored.importState(exported);

    expect(restored.getAll()).toEqual(buffer.getAll());
    expect(restored.getLatest()?.tick).toBe(50);
    expect(TRAIT_NAMES.length).toBe(6);
    expect(DIET_HERBIVORE).toBe(0);
    expect(DIET_CARNIVORE).toBe(1);
  });
});
