import { describe, expect, it } from 'vitest';
import {
  computeEffectiveMaxSpeed,
  computeFoodIntakeMultiplier,
  computeGeneticDistance,
  computeMaxEnergy,
  computeMetabolicCostPerSecond,
  computeOptimalTemperature,
  computeThermalStress,
  createRandomGenome,
  reproduceGenome,
} from '../genetics.ts';
import { SeededRng } from '../prng.ts';
import {
  NN_WEIGHT_COUNT,
  TRAIT_BOUNDS,
  TRAIT_NAMES,
  type Genome,
  type PhysicalTraits,
} from '../types.ts';

function makeTraits(overrides?: Partial<PhysicalTraits>): PhysicalTraits {
  return {
    speed: 110,
    size: 10,
    visionRange: 130,
    energyEfficiency: 0.5,
    mutationRate: 0.12,
    mutationStrength: 0.1,
    ...overrides,
  };
}

describe('genetics & metabolic trade-offs', () => {
  it('creates random genomes strictly within TRAIT_BOUNDS', () => {
    const rng = new SeededRng(42);
    for (let i = 0; i < 50; i++) {
      const g = createRandomGenome(rng, 'herbivore');
      expect(g.diet).toBe('herbivore');
      expect(g.weights.length).toBe(NN_WEIGHT_COUNT);
      for (const name of TRAIT_NAMES) {
        expect(g.traits[name]).toBeGreaterThanOrEqual(TRAIT_BOUNDS[name].min);
        expect(g.traits[name]).toBeLessThanOrEqual(TRAIT_BOUNDS[name].max);
      }
    }
  });

  it('clamps all traits to TRAIT_BOUNDS and weights to [-4, 4] across aggressive mutation', () => {
    const rng = new SeededRng(99);
    let current: Genome = {
      diet: 'herbivore',
      traits: makeTraits({
        speed: TRAIT_BOUNDS.speed.max,
        size: TRAIT_BOUNDS.size.min,
        visionRange: TRAIT_BOUNDS.visionRange.max,
        energyEfficiency: TRAIT_BOUNDS.energyEfficiency.min,
        mutationRate: TRAIT_BOUNDS.mutationRate.max,
        mutationStrength: TRAIT_BOUNDS.mutationStrength.max,
      }),
      weights: new Float32Array(NN_WEIGHT_COUNT).fill(3.9),
    };

    for (let i = 0; i < 1000; i++) {
      current = reproduceGenome(rng, current, null, 0);
      for (const name of TRAIT_NAMES) {
        expect(current.traits[name]).toBeGreaterThanOrEqual(TRAIT_BOUNDS[name].min);
        expect(current.traits[name]).toBeLessThanOrEqual(TRAIT_BOUNDS[name].max);
      }
      for (let w = 0; w < current.weights.length; w++) {
        expect(current.weights[w]).toBeGreaterThanOrEqual(-4);
        expect(current.weights[w]).toBeLessThanOrEqual(4);
      }
    }
  });

  it('mixes parental traits and weights during sexual crossover', () => {
    const rng = new SeededRng(2026);
    const parentA: Genome = {
      diet: 'herbivore',
      traits: makeTraits({
        speed: TRAIT_BOUNDS.speed.min,
        size: TRAIT_BOUNDS.size.min,
        visionRange: TRAIT_BOUNDS.visionRange.min,
        energyEfficiency: TRAIT_BOUNDS.energyEfficiency.min,
        mutationRate: 0.01,
        mutationStrength: 0.02,
      }),
      weights: new Float32Array(NN_WEIGHT_COUNT).fill(-1),
    };
    const parentB: Genome = {
      diet: 'herbivore',
      traits: makeTraits({
        speed: TRAIT_BOUNDS.speed.max,
        size: TRAIT_BOUNDS.size.max,
        visionRange: TRAIT_BOUNDS.visionRange.max,
        energyEfficiency: TRAIT_BOUNDS.energyEfficiency.max,
        mutationRate: 0.01,
        mutationStrength: 0.02,
      }),
      weights: new Float32Array(NN_WEIGHT_COUNT).fill(1),
    };

    const child = reproduceGenome(rng, parentA, parentB, 0);
    const hasNeg = Array.from(child.weights).some((w) => w < -0.5);
    const hasPos = Array.from(child.weights).some((w) => w > 0.5);
    expect(hasNeg).toBe(true);
    expect(hasPos).toBe(true);
  });

  it('respects dietMutationChance (0 never flips, 1 always flips)', () => {
    const rng = new SeededRng(55);
    const base = createRandomGenome(rng, 'herbivore');

    for (let i = 0; i < 20; i++) {
      expect(reproduceGenome(rng, base, null, 0).diet).toBe('herbivore');
      expect(reproduceGenome(rng, base, null, 1).diet).toBe('carnivore');
    }
  });

  it('scales mutation rate and strength via global multipliers while preserving bounds', () => {
    const base = createRandomGenome(new SeededRng(33), 'herbivore');
    base.traits.mutationRate = 0.05;
    base.traits.mutationStrength = 0.05;

    const zeroMut = reproduceGenome(new SeededRng(88), base, null, 0, 0, 1);
    expect(zeroMut.traits).toEqual(base.traits);
    expect(Array.from(zeroMut.weights)).toEqual(Array.from(base.weights));

    const boosted = reproduceGenome(new SeededRng(88), base, null, 0, 20, 4);
    expect(boosted.traits.speed).not.toBe(base.traits.speed);
    for (const name of TRAIT_NAMES) {
      expect(boosted.traits[name]).toBeGreaterThanOrEqual(TRAIT_BOUNDS[name].min);
      expect(boosted.traits[name]).toBeLessThanOrEqual(TRAIT_BOUNDS[name].max);
    }
  });

  it('enforces size, quadratic speed, vision, and efficiency energy trade-offs', () => {
    const small = makeTraits({ size: 6 });
    const large = makeTraits({ size: 18 });
    expect(computeMaxEnergy(large.size)).toBeGreaterThan(computeMaxEnergy(small.size));
    expect(computeMetabolicCostPerSecond(large, 0, 0.5)).toBeGreaterThan(
      computeMetabolicCostPerSecond(small, 0, 0.5),
    );

    const stationary = computeMetabolicCostPerSecond(makeTraits(), 0, 0.5);
    const mediumSpeed = computeMetabolicCostPerSecond(makeTraits(), 60, 0.5);
    const doubleSpeed = computeMetabolicCostPerSecond(makeTraits(), 120, 0.5);
    expect(doubleSpeed - stationary).toBeGreaterThan(2 * (mediumSpeed - stationary));

    const narrowVision = makeTraits({ visionRange: 60 });
    const wideVision = makeTraits({ visionRange: 240 });
    expect(computeMetabolicCostPerSecond(wideVision, 50, 0.5)).toBeGreaterThan(
      computeMetabolicCostPerSecond(narrowVision, 50, 0.5),
    );

    const lowEff = makeTraits({ energyEfficiency: 0.15 });
    const highEff = makeTraits({ energyEfficiency: 0.9 });
    expect(computeMetabolicCostPerSecond(highEff, 80, 0.5)).toBeLessThan(
      computeMetabolicCostPerSecond(lowEff, 80, 0.5),
    );
    expect(computeEffectiveMaxSpeed(highEff.speed, highEff.energyEfficiency)).toBeLessThan(
      computeEffectiveMaxSpeed(lowEff.speed, lowEff.energyEfficiency),
    );
    expect(computeFoodIntakeMultiplier(highEff.energyEfficiency)).toBeLessThan(
      computeFoodIntakeMultiplier(lowEff.energyEfficiency),
    );
  });

  it("models Bergmann's Rule thermal stress across hot and cold climates", () => {
    const small = makeTraits({ size: 5 });
    const large = makeTraits({ size: 19 });

    expect(computeOptimalTemperature(small.size)).toBeGreaterThan(
      computeOptimalTemperature(large.size),
    );
    expect(computeThermalStress(small.size, 0.95)).toBeLessThan(0.2);

    // Hot arena: large organism pays much higher thermal cost
    expect(computeMetabolicCostPerSecond(large, 0, 0.95)).toBeGreaterThan(
      computeMetabolicCostPerSecond(small, 0, 0.95),
    );
    // Cold arena: small organism pays much higher thermal cost
    expect(computeMetabolicCostPerSecond(small, 0, 0.05)).toBeGreaterThan(
      computeMetabolicCostPerSecond(large, 0, 0.05),
    );
  });

  it('computes zero genetic distance for identical genomes and positive symmetric distance otherwise', () => {
    const rng = new SeededRng(12);
    const a = createRandomGenome(rng, 'herbivore');
    const b = createRandomGenome(rng, 'herbivore');

    expect(computeGeneticDistance(a.traits, a.weights, a.traits, a.weights)).toBe(0);
    const dAB = computeGeneticDistance(a.traits, a.weights, b.traits, b.weights);
    const dBA = computeGeneticDistance(b.traits, b.weights, a.traits, a.weights);
    expect(dAB).toBeGreaterThan(0);
    expect(dAB).toBeCloseTo(dBA, 10);
  });
});
