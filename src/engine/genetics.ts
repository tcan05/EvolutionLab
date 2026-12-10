import { clamp } from './geometry.ts';
import { createInitialWeights } from './neural-net.ts';
import type { SeededRng } from './prng.ts';
import {
  NN_WEIGHT_COUNT,
  TRAIT_BOUNDS,
  TRAIT_NAMES,
  type DietType,
  type Genome,
  type PhysicalTraits,
  type TraitName,
} from './types.ts';

const WEIGHT_BOUND = 4;

export function cloneTraits(traits: PhysicalTraits): PhysicalTraits {
  return {
    speed: traits.speed,
    size: traits.size,
    visionRange: traits.visionRange,
    energyEfficiency: traits.energyEfficiency,
    mutationRate: traits.mutationRate,
    mutationStrength: traits.mutationStrength,
  };
}

export function clampTraits(traits: PhysicalTraits): PhysicalTraits {
  return {
    speed: clamp(traits.speed, TRAIT_BOUNDS.speed.min, TRAIT_BOUNDS.speed.max),
    size: clamp(traits.size, TRAIT_BOUNDS.size.min, TRAIT_BOUNDS.size.max),
    visionRange: clamp(
      traits.visionRange,
      TRAIT_BOUNDS.visionRange.min,
      TRAIT_BOUNDS.visionRange.max,
    ),
    energyEfficiency: clamp(
      traits.energyEfficiency,
      TRAIT_BOUNDS.energyEfficiency.min,
      TRAIT_BOUNDS.energyEfficiency.max,
    ),
    mutationRate: clamp(
      traits.mutationRate,
      TRAIT_BOUNDS.mutationRate.min,
      TRAIT_BOUNDS.mutationRate.max,
    ),
    mutationStrength: clamp(
      traits.mutationStrength,
      TRAIT_BOUNDS.mutationStrength.min,
      TRAIT_BOUNDS.mutationStrength.max,
    ),
  };
}

export function createRandomGenome(rng: SeededRng, diet: DietType): Genome {
  const isCarnivore = diet === 'carnivore';
  const traits: PhysicalTraits = {
    speed: rng.nextRange(
      TRAIT_BOUNDS.speed.min * (isCarnivore ? 1.7 : 1.3),
      TRAIT_BOUNDS.speed.max * (isCarnivore ? 0.8 : 0.75),
    ),
    size: rng.nextRange(
      TRAIT_BOUNDS.size.min * (isCarnivore ? 1.6 : 1.4),
      TRAIT_BOUNDS.size.max * 0.75,
    ),
    visionRange: rng.nextRange(
      TRAIT_BOUNDS.visionRange.min * (isCarnivore ? 1.9 : 1.4),
      TRAIT_BOUNDS.visionRange.max * (isCarnivore ? 0.85 : 0.75),
    ),
    energyEfficiency: rng.nextRange(0.25, 0.75),
    mutationRate: rng.nextRange(0.05, 0.2),
    mutationStrength: rng.nextRange(0.05, 0.16),
  };

  return {
    diet,
    traits: clampTraits(traits),
    weights: createInitialWeights(rng, diet),
  };
}

export function reproduceGenome(
  rng: SeededRng,
  parentA: Genome,
  parentB: Genome | null,
  dietMutationChance: number,
  rateMultiplier = 1,
  strengthMultiplier = 1,
): Genome {
  const baseRate = parentB
    ? 0.5 * (parentA.traits.mutationRate + parentB.traits.mutationRate)
    : parentA.traits.mutationRate;
  const baseStrength = parentB
    ? 0.5 * (parentA.traits.mutationStrength + parentB.traits.mutationStrength)
    : parentA.traits.mutationStrength;
  const rate = clamp(baseRate * rateMultiplier, 0, 1);
  const strength = clamp(baseStrength * strengthMultiplier, 0, 1.5);

  const traits = cloneTraits(parentA.traits);
  for (let i = 0; i < TRAIT_NAMES.length; i++) {
    const key: TraitName = TRAIT_NAMES[i];
    const bounds = TRAIT_BOUNDS[key];
    let val = parentB && rng.next() < 0.5 ? parentB.traits[key] : parentA.traits[key];
    if (rng.next() < rate) {
      val += rng.nextGaussian() * strength * (bounds.max - bounds.min);
    }
    traits[key] = clamp(val, bounds.min, bounds.max);
  }

  const weights = new Float32Array(NN_WEIGHT_COUNT);
  for (let i = 0; i < NN_WEIGHT_COUNT; i++) {
    let w = parentB && rng.next() < 0.5 ? parentB.weights[i] : parentA.weights[i];
    if (rng.next() < rate) {
      w += rng.nextGaussian() * strength * 2;
    }
    weights[i] = clamp(w, -WEIGHT_BOUND, WEIGHT_BOUND);
  }

  let diet = parentA.diet;
  if (dietMutationChance > 0 && rng.next() < dietMutationChance) {
    diet = diet === 'herbivore' ? 'carnivore' : 'herbivore';
  }

  return { diet, traits, weights };
}

export function computeMaxEnergy(size: number): number {
  return 40 + size * 8;
}

export function computeEffectiveMaxSpeed(speed: number, energyEfficiency: number): number {
  return speed * (1.15 - 0.35 * energyEfficiency);
}

export function computeFoodIntakeMultiplier(energyEfficiency: number): number {
  return 1.15 - 0.3 * energyEfficiency;
}

export function computeOptimalTemperature(size: number): number {
  const span = TRAIT_BOUNDS.size.max - TRAIT_BOUNDS.size.min;
  return clamp(1 - (size - TRAIT_BOUNDS.size.min) / span, 0, 1);
}

export function computeThermalStress(size: number, ambientTemperature: number): number {
  return clamp(ambientTemperature - computeOptimalTemperature(size), -1, 1);
}

export function computeLocalTemperature(
  x: number,
  arenaWidth: number,
  temperature: number,
  temperatureGradient: number,
): number {
  if (temperatureGradient === 0 || arenaWidth <= 0) {
    return temperature;
  }
  const normalizedX = (x / arenaWidth) * 2 - 1;
  return clamp(temperature + normalizedX * temperatureGradient, 0, 1);
}

export function computeMetabolicCostPerSecond(
  traits: PhysicalTraits,
  actualSpeed: number,
  ambientTemperature: number,
): number {
  const sizeRatio = traits.size / 10;
  const basal = 0.35 * Math.pow(sizeRatio, 1.5);
  const movement = 0.00028 * sizeRatio * sizeRatio * actualSpeed * actualSpeed;
  const vision = 0.45 * Math.pow(traits.visionRange / 100, 1.5);
  const thermal = 3.0 * Math.abs(ambientTemperature - computeOptimalTemperature(traits.size));
  const efficiencyFactor = 1.25 - 0.65 * traits.energyEfficiency;
  return (basal + movement + vision + thermal) * efficiencyFactor;
}

export function computeSenescenceMultiplier(ageTicks: number, senescenceAgeTicks: number): number {
  if (ageTicks <= senescenceAgeTicks) return 1;
  const over = (ageTicks - senescenceAgeTicks) / 1200;
  return 1 + over * over * 2.5;
}

export function computeGeneticDistanceBreakdown(
  traitsA: PhysicalTraits,
  weightsA: Float32Array,
  traitsB: PhysicalTraits,
  weightsB: Float32Array,
  offsetA = 0,
  offsetB = 0,
): { total: number; traitRms: number; weightRms: number } {
  let traitSqSum = 0;
  for (let i = 0; i < TRAIT_NAMES.length; i++) {
    const key = TRAIT_NAMES[i];
    const bounds = TRAIT_BOUNDS[key];
    const diff = (traitsA[key] - traitsB[key]) / (bounds.max - bounds.min);
    traitSqSum += diff * diff;
  }
  const traitRms = Math.sqrt(traitSqSum / TRAIT_NAMES.length);

  let weightSqSum = 0;
  for (let i = 0; i < NN_WEIGHT_COUNT; i++) {
    const diff = (weightsA[offsetA + i] - weightsB[offsetB + i]) / (WEIGHT_BOUND * 2);
    weightSqSum += diff * diff;
  }
  const weightRms = Math.sqrt(weightSqSum / NN_WEIGHT_COUNT);

  return {
    total: 0.6 * traitRms + 0.4 * weightRms,
    traitRms,
    weightRms,
  };
}

export function computeGeneticDistance(
  traitsA: PhysicalTraits,
  weightsA: Float32Array,
  traitsB: PhysicalTraits,
  weightsB: Float32Array,
  offsetA = 0,
  offsetB = 0,
): number {
  return computeGeneticDistanceBreakdown(
    traitsA,
    weightsA,
    traitsB,
    weightsB,
    offsetA,
    offsetB,
  ).total;
}
