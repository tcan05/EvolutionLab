import { NN_WEIGHT_COUNT, type SimulationSnapshot } from './types.ts';

export type SnapshotValidationResult =
  | { readonly ok: true; readonly snapshot: SimulationSnapshot }
  | { readonly ok: false; readonly error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPositiveFinite(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0;
}

function isNonNegativeFinite(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0;
}

function isNonNegativeInt(value: unknown): value is number {
  return isNonNegativeFinite(value) && Number.isInteger(value);
}

function isDiet(value: unknown): value is 'herbivore' | 'carnivore' {
  return value === 'herbivore' || value === 'carnivore';
}

function isFiniteNumberArray(value: unknown, expectedLength: number): boolean {
  if (!Array.isArray(value) || value.length !== expectedLength) return false;
  for (let i = 0; i < expectedLength; i++) {
    if (!isFiniteNumber(value[i])) return false;
  }
  return true;
}

function isValidTraits(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isPositiveFinite(value.speed) &&
    isPositiveFinite(value.size) &&
    isPositiveFinite(value.visionRange) &&
    isFiniteNumber(value.energyEfficiency) &&
    isFiniteNumber(value.mutationRate) &&
    isFiniteNumber(value.mutationStrength)
  );
}

export function validateSimulationSnapshot(raw: unknown): SnapshotValidationResult {
  if (!isRecord(raw)) {
    return { ok: false, error: 'Snapshot file must be a JSON object.' };
  }

  if (raw.version !== 2) {
    return {
      ok: false,
      error: `Unsupported snapshot version (${String(raw.version ?? 'missing')}); expected version 2.`,
    };
  }

  const cfg = raw.config;
  if (
    !isRecord(cfg) ||
    !isFiniteNumber(cfg.seed) ||
    !isPositiveFinite(cfg.arenaWidth) ||
    !isPositiveFinite(cfg.arenaHeight) ||
    (cfg.cellSize !== undefined && !isPositiveFinite(cfg.cellSize)) ||
    (cfg.maxAgents !== undefined && !isNonNegativeInt(cfg.maxAgents)) ||
    (cfg.maxFood !== undefined && !isNonNegativeInt(cfg.maxFood)) ||
    (cfg.maxCarrion !== undefined && !isNonNegativeInt(cfg.maxCarrion))
  ) {
    return { ok: false, error: 'Snapshot is missing a valid simulation configuration.' };
  }

  if (
    !isNonNegativeFinite(raw.tick) ||
    !isFiniteNumber(raw.nextAgentId) ||
    !isFiniteNumber(raw.nextCladeId) ||
    !isFiniteNumber(raw.nextObstacleId) ||
    !isFiniteNumber(raw.foodRegenAccumulator) ||
    !isNonNegativeFinite(raw.birthsSinceLastSample) ||
    !isNonNegativeFinite(raw.deathsSinceLastSample)
  ) {
    return { ok: false, error: 'Snapshot is missing valid simulation counters.' };
  }

  if (
    !isRecord(raw.rng) ||
    !isFiniteNumber(raw.rng.state) ||
    typeof raw.rng.hasSpare !== 'boolean' ||
    !isFiniteNumber(raw.rng.spare)
  ) {
    return { ok: false, error: 'Snapshot is missing valid PRNG state.' };
  }

  if (!isRecord(raw.environment) || !isFiniteNumber(raw.environment.temperature) || !isFiniteNumber(raw.environment.foodRegenMultiplier)) {
    return { ok: false, error: 'Snapshot is missing valid environment parameters.' };
  }

  if (
    !Array.isArray(raw.obstacles) ||
    !Array.isArray(raw.foodPatches) ||
    !Array.isArray(raw.agents) ||
    !Array.isArray(raw.foods) ||
    !Array.isArray(raw.carrions) ||
    !Array.isArray(raw.clades) ||
    !Array.isArray(raw.telemetry)
  ) {
    return { ok: false, error: 'Snapshot arrays (agents, foods, carrions, clades, telemetry) are incomplete.' };
  }

  for (let i = 0; i < raw.obstacles.length; i++) {
    const o = raw.obstacles[i];
    if (
      !isRecord(o) ||
      !isFiniteNumber(o.id) ||
      !isFiniteNumber(o.x) ||
      !isFiniteNumber(o.y) ||
      !isPositiveFinite(o.width) ||
      !isPositiveFinite(o.height)
    ) {
      return { ok: false, error: `Obstacle entry #${i} is malformed.` };
    }
  }

  for (let i = 0; i < raw.foodPatches.length; i++) {
    const p = raw.foodPatches[i];
    if (!isRecord(p) || !isFiniteNumber(p.x) || !isFiniteNumber(p.y) || !isPositiveFinite(p.radius)) {
      return { ok: false, error: `Food patch entry #${i} is malformed.` };
    }
  }

  for (let i = 0; i < raw.foods.length; i++) {
    const f = raw.foods[i];
    if (!isRecord(f) || !isFiniteNumber(f.x) || !isFiniteNumber(f.y) || !isNonNegativeFinite(f.energy)) {
      return { ok: false, error: `Food entry #${i} is malformed.` };
    }
  }

  for (let i = 0; i < raw.carrions.length; i++) {
    const c = raw.carrions[i];
    if (
      !isRecord(c) ||
      !isFiniteNumber(c.x) ||
      !isFiniteNumber(c.y) ||
      !isNonNegativeFinite(c.energy) ||
      !isPositiveFinite(c.maxEnergy)
    ) {
      return { ok: false, error: `Carrion entry #${i} is malformed.` };
    }
  }

  for (let i = 0; i < raw.agents.length; i++) {
    const a = raw.agents[i];
    if (
      !isRecord(a) ||
      !isFiniteNumber(a.id) ||
      !isFiniteNumber(a.x) ||
      !isFiniteNumber(a.y) ||
      !isFiniteNumber(a.heading) ||
      !isFiniteNumber(a.currentSpeed) ||
      !isFiniteNumber(a.energy) ||
      !isPositiveFinite(a.maxEnergy) ||
      !isNonNegativeFinite(a.ageTicks) ||
      !isNonNegativeFinite(a.generation) ||
      !isFiniteNumber(a.cladeId) ||
      !isFiniteNumber(a.attackCooldown) ||
      !isFiniteNumber(a.reproduceCooldown) ||
      (a.offspringCount !== undefined && !isNonNegativeFinite(a.offspringCount)) ||
      (a.memory !== undefined && !isFiniteNumberArray(a.memory, 2)) ||
      !isDiet(a.diet) ||
      !isValidTraits(a.traits) ||
      !isFiniteNumberArray(a.weights, NN_WEIGHT_COUNT)
    ) {
      return {
        ok: false,
        error: `Agent entry #${i} is malformed or has incompatible neural weights (expected ${NN_WEIGHT_COUNT}).`,
      };
    }
  }

  for (let i = 0; i < raw.clades.length; i++) {
    const c = raw.clades[i];
    if (
      !isRecord(c) ||
      !isFiniteNumber(c.id) ||
      (c.parentId !== null && !isFiniteNumber(c.parentId)) ||
      !isDiet(c.diet) ||
      !isFiniteNumber(c.birthTick) ||
      (c.extinctionTick !== null && !isFiniteNumber(c.extinctionTick)) ||
      !isValidTraits(c.founderTraits) ||
      !isFiniteNumberArray(c.founderWeights, NN_WEIGHT_COUNT)
    ) {
      return {
        ok: false,
        error: `Clade entry #${i} is malformed or has incompatible founder weights.`,
      };
    }
  }

  return { ok: true, snapshot: raw as unknown as SimulationSnapshot };
}
