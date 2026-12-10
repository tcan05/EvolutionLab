import { clampTraits } from './genetics.ts';
import {
  DIET_CARNIVORE,
  DIET_HERBIVORE,
  FOCUS_CARRION,
  FOCUS_FOOD,
  FOCUS_NONE,
  FOCUS_PREDATOR,
  FOCUS_PREY,
  NN_WEIGHT_COUNT,
  type AgentSnapshot,
  type DietCode,
  type DietType,
  type FocusKind,
  type Genome,
  type PhysicalTraits,
  type SerializedAgent,
  type TraitName,
} from './types.ts';

function toFocusKind(code: number): FocusKind {
  if (code === FOCUS_FOOD) return FOCUS_FOOD;
  if (code === FOCUS_PREDATOR) return FOCUS_PREDATOR;
  if (code === FOCUS_PREY) return FOCUS_PREY;
  if (code === FOCUS_CARRION) return FOCUS_CARRION;
  return FOCUS_NONE;
}

export function dietToCode(diet: DietType): DietCode {
  return diet === 'carnivore' ? DIET_CARNIVORE : DIET_HERBIVORE;
}

export function codeToDiet(code: number): DietType {
  return code === DIET_CARNIVORE ? 'carnivore' : 'herbivore';
}

export function emptyTraits(): PhysicalTraits {
  return {
    speed: 0,
    size: 0,
    visionRange: 0,
    energyEfficiency: 0,
    mutationRate: 0,
    mutationStrength: 0,
  };
}

/**
 * Dense pre-allocated Structure-of-Arrays pool for active organisms.
 */
export class AgentPool {
  count = 0;
  readonly capacity: number;
  readonly id: Int32Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly heading: Float32Array;
  readonly currentSpeed: Float32Array;
  readonly energy: Float32Array;
  readonly maxEnergy: Float32Array;
  readonly ageTicks: Int32Array;
  readonly generation: Int32Array;
  readonly cladeId: Int32Array;
  readonly offspringCount: Int32Array;
  readonly diet: Uint8Array;
  readonly attackCooldown: Float32Array;
  readonly reproduceCooldown: Float32Array;
  readonly speed: Float32Array;
  readonly size: Float32Array;
  readonly visionRange: Float32Array;
  readonly energyEfficiency: Float32Array;
  readonly mutationRate: Float32Array;
  readonly mutationStrength: Float32Array;
  readonly weights: Float32Array;
  readonly mem0: Float32Array;
  readonly mem1: Float32Array;
  readonly wantReproduce: Uint8Array;
  readonly killedByPredator: Uint8Array;
  readonly focusX: Float32Array;
  readonly focusY: Float32Array;
  readonly focusKind: Uint8Array;
  readonly traitArrays: Record<TraitName, Float32Array>;

  constructor(maxAgents: number) {
    this.capacity = maxAgents;
    this.id = new Int32Array(maxAgents);
    this.x = new Float32Array(maxAgents);
    this.y = new Float32Array(maxAgents);
    this.heading = new Float32Array(maxAgents);
    this.currentSpeed = new Float32Array(maxAgents);
    this.energy = new Float32Array(maxAgents);
    this.maxEnergy = new Float32Array(maxAgents);
    this.ageTicks = new Int32Array(maxAgents);
    this.generation = new Int32Array(maxAgents);
    this.cladeId = new Int32Array(maxAgents);
    this.offspringCount = new Int32Array(maxAgents);
    this.diet = new Uint8Array(maxAgents);
    this.attackCooldown = new Float32Array(maxAgents);
    this.reproduceCooldown = new Float32Array(maxAgents);
    this.speed = new Float32Array(maxAgents);
    this.size = new Float32Array(maxAgents);
    this.visionRange = new Float32Array(maxAgents);
    this.energyEfficiency = new Float32Array(maxAgents);
    this.mutationRate = new Float32Array(maxAgents);
    this.mutationStrength = new Float32Array(maxAgents);
    this.weights = new Float32Array(maxAgents * NN_WEIGHT_COUNT);
    this.mem0 = new Float32Array(maxAgents);
    this.mem1 = new Float32Array(maxAgents);
    this.wantReproduce = new Uint8Array(maxAgents);
    this.killedByPredator = new Uint8Array(maxAgents);
    this.focusX = new Float32Array(maxAgents);
    this.focusY = new Float32Array(maxAgents);
    this.focusKind = new Uint8Array(maxAgents);
    this.traitArrays = {
      speed: this.speed,
      size: this.size,
      visionRange: this.visionRange,
      energyEfficiency: this.energyEfficiency,
      mutationRate: this.mutationRate,
      mutationStrength: this.mutationStrength,
    };
  }

  writeAt(
    idx: number,
    id: number,
    x: number,
    y: number,
    heading: number,
    currentSpeed: number,
    energy: number,
    maxEnergy: number,
    ageTicks: number,
    generation: number,
    cladeId: number,
    attackCooldown: number,
    reproduceCooldown: number,
    genome: Genome,
    offspringCount = 0,
    mem0 = 0,
    mem1 = 0,
  ): number {
    this.id[idx] = id;
    this.x[idx] = x;
    this.y[idx] = y;
    this.heading[idx] = heading;
    this.currentSpeed[idx] = currentSpeed;
    this.energy[idx] = energy;
    this.maxEnergy[idx] = maxEnergy;
    this.ageTicks[idx] = ageTicks;
    this.generation[idx] = generation;
    this.cladeId[idx] = cladeId;
    this.offspringCount[idx] = offspringCount;
    this.diet[idx] = dietToCode(genome.diet);
    this.attackCooldown[idx] = attackCooldown;
    this.reproduceCooldown[idx] = reproduceCooldown;
    this.speed[idx] = genome.traits.speed;
    this.size[idx] = genome.traits.size;
    this.visionRange[idx] = genome.traits.visionRange;
    this.energyEfficiency[idx] = genome.traits.energyEfficiency;
    this.mutationRate[idx] = genome.traits.mutationRate;
    this.mutationStrength[idx] = genome.traits.mutationStrength;
    this.focusX[idx] = 0;
    this.focusY[idx] = 0;
    this.focusKind[idx] = FOCUS_NONE;
    this.killedByPredator[idx] = 0;
    this.mem0[idx] = mem0;
    this.mem1[idx] = mem1;
    this.weights.set(genome.weights, idx * NN_WEIGHT_COUNT);
    return idx;
  }

  copySlot(src: number, dst: number): void {
    this.id[dst] = this.id[src];
    this.x[dst] = this.x[src];
    this.y[dst] = this.y[src];
    this.heading[dst] = this.heading[src];
    this.currentSpeed[dst] = this.currentSpeed[src];
    this.energy[dst] = this.energy[src];
    this.maxEnergy[dst] = this.maxEnergy[src];
    this.ageTicks[dst] = this.ageTicks[src];
    this.generation[dst] = this.generation[src];
    this.cladeId[dst] = this.cladeId[src];
    this.offspringCount[dst] = this.offspringCount[src];
    this.diet[dst] = this.diet[src];
    this.attackCooldown[dst] = this.attackCooldown[src];
    this.reproduceCooldown[dst] = this.reproduceCooldown[src];
    this.speed[dst] = this.speed[src];
    this.size[dst] = this.size[src];
    this.visionRange[dst] = this.visionRange[src];
    this.energyEfficiency[dst] = this.energyEfficiency[src];
    this.mutationRate[dst] = this.mutationRate[src];
    this.mutationStrength[dst] = this.mutationStrength[src];
    this.focusX[dst] = this.focusX[src];
    this.focusY[dst] = this.focusY[src];
    this.focusKind[dst] = this.focusKind[src];
    this.killedByPredator[dst] = this.killedByPredator[src];
    this.mem0[dst] = this.mem0[src];
    this.mem1[dst] = this.mem1[src];

    const srcOff = src * NN_WEIGHT_COUNT;
    const dstOff = dst * NN_WEIGHT_COUNT;
    this.weights.copyWithin(dstOff, srcOff, srcOff + NN_WEIGHT_COUNT);
  }

  readTraitsInto(i: number, out: PhysicalTraits): void {
    out.speed = this.speed[i];
    out.size = this.size[i];
    out.visionRange = this.visionRange[i];
    out.energyEfficiency = this.energyEfficiency[i];
    out.mutationRate = this.mutationRate[i];
    out.mutationStrength = this.mutationStrength[i];
  }

  extractGenomeView(i: number): Genome {
    const traits = emptyTraits();
    this.readTraitsInto(i, traits);
    const start = i * NN_WEIGHT_COUNT;
    return {
      diet: codeToDiet(this.diet[i]),
      traits,
      weights: this.weights.subarray(start, start + NN_WEIGHT_COUNT),
    };
  }

  getSnapshotById(agentId: number): AgentSnapshot | null {
    for (let i = 0; i < this.count; i++) {
      if (this.id[i] !== agentId) continue;
      const traits = emptyTraits();
      this.readTraitsInto(i, traits);
      const start = i * NN_WEIGHT_COUNT;
      return {
        id: this.id[i],
        x: this.x[i],
        y: this.y[i],
        heading: this.heading[i],
        currentSpeed: this.currentSpeed[i],
        energy: this.energy[i],
        maxEnergy: this.maxEnergy[i],
        ageTicks: this.ageTicks[i],
        generation: this.generation[i],
        cladeId: this.cladeId[i],
        offspringCount: this.offspringCount[i],
        focusKind: toFocusKind(this.focusKind[i]),
        focusX: this.focusX[i],
        focusY: this.focusY[i],
        genome: {
          diet: codeToDiet(this.diet[i]),
          traits,
          weights: this.weights.slice(start, start + NN_WEIGHT_COUNT),
        },
      };
    }
    return null;
  }

  serialize(): SerializedAgent[] {
    const agents: SerializedAgent[] = [];
    for (let i = 0; i < this.count; i++) {
      const traits = emptyTraits();
      this.readTraitsInto(i, traits);
      const start = i * NN_WEIGHT_COUNT;
      agents.push({
        id: this.id[i],
        x: this.x[i],
        y: this.y[i],
        heading: this.heading[i],
        currentSpeed: this.currentSpeed[i],
        energy: this.energy[i],
        maxEnergy: this.maxEnergy[i],
        ageTicks: this.ageTicks[i],
        generation: this.generation[i],
        cladeId: this.cladeId[i],
        offspringCount: this.offspringCount[i],
        attackCooldown: this.attackCooldown[i],
        reproduceCooldown: this.reproduceCooldown[i],
        diet: codeToDiet(this.diet[i]),
        traits,
        weights: Array.from(this.weights.subarray(start, start + NN_WEIGHT_COUNT)),
        memory: [this.mem0[i], this.mem1[i]],
      });
    }
    return agents;
  }

  deserialize(agents: readonly SerializedAgent[]): void {
    this.count = Math.min(agents.length, this.capacity);
    for (let i = 0; i < this.count; i++) {
      const a = agents[i];
      this.writeAt(
        i,
        a.id,
        a.x,
        a.y,
        a.heading,
        a.currentSpeed,
        a.energy,
        a.maxEnergy,
        a.ageTicks,
        a.generation,
        a.cladeId,
        a.attackCooldown,
        a.reproduceCooldown,
        {
          diet: a.diet,
          traits: clampTraits(a.traits),
          weights: new Float32Array(a.weights),
        },
        a.offspringCount ?? 0,
        a.memory?.[0] ?? 0,
        a.memory?.[1] ?? 0,
      );
    }
  }
}
