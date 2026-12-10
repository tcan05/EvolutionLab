import { cloneTraits, computeGeneticDistanceBreakdown } from './genetics.ts';
import { clamp } from './geometry.ts';
import type {
  CladeNode,
  DietType,
  DivergenceReason,
  Genome,
  PhysicalTraits,
  SerializedClade,
} from './types.ts';

interface InternalClade {
  id: number;
  parentId: number | null;
  diet: DietType;
  birthTick: number;
  foundingGeneration: number;
  extinctionTick: number | null;
  currentPopulation: number;
  peakPopulation: number;
  totalBorn: number;
  divergenceReason: DivergenceReason;
  divergenceDistance: number;
  founderTraits: PhysicalTraits;
  founderWeights: Float32Array;
}

/**
 * Founder-centroid phylogenetic tracker with deterministic extinct-leaf pruning
 * to keep memory strictly bounded during long-running evolutionary simulations.
 */
export class PhylogenyTracker {
  private speciationThreshold: number;
  private readonly maxClades: number;
  private nextCladeId = 1;
  private clades = new Map<number, InternalClade>();

  constructor(speciationThreshold: number, maxClades: number) {
    this.speciationThreshold = speciationThreshold;
    this.maxClades = Math.max(1, maxClades);
  }

  setSpeciationThreshold(threshold: number): void {
    this.speciationThreshold = clamp(threshold, 0.05, 0.9);
  }

  clear(): void {
    this.nextCladeId = 1;
    this.clades.clear();
  }

  createRootClade(
    founder: Genome,
    tick: number,
    foundingGeneration = 0,
    initialPopulation = 1,
  ): number {
    return this.insertClade(
      null,
      founder,
      tick,
      foundingGeneration,
      initialPopulation,
      'root',
      0,
    );
  }

  registerOffspring(
    parentCladeId: number,
    offspring: Genome,
    tick: number,
    foundingGeneration = 0,
  ): number {
    const parent = this.clades.get(parentCladeId);
    if (!parent) {
      return this.createRootClade(offspring, tick, foundingGeneration);
    }

    const dietChanged = parent.diet !== offspring.diet;
    const dist = computeGeneticDistanceBreakdown(
      parent.founderTraits,
      parent.founderWeights,
      offspring.traits,
      offspring.weights,
    );

    if (!dietChanged && dist.total <= this.speciationThreshold) {
      parent.currentPopulation++;
      parent.totalBorn++;
      if (parent.currentPopulation > parent.peakPopulation) {
        parent.peakPopulation = parent.currentPopulation;
      }
      parent.extinctionTick = null;
      return parent.id;
    }

    const reason: DivergenceReason = dietChanged
      ? 'diet'
      : 0.6 * dist.traitRms >= 0.4 * dist.weightRms
        ? 'traits'
        : 'neural';

    return this.insertClade(
      parent.id,
      offspring,
      tick,
      foundingGeneration,
      1,
      reason,
      dist.total,
    );
  }

  recordBirthInClade(cladeId: number): void {
    const node = this.clades.get(cladeId);
    if (!node) return;
    node.currentPopulation++;
    node.totalBorn++;
    if (node.currentPopulation > node.peakPopulation) {
      node.peakPopulation = node.currentPopulation;
    }
    node.extinctionTick = null;
  }

  recordDeath(cladeId: number, tick: number): void {
    const node = this.clades.get(cladeId);
    if (!node || node.currentPopulation <= 0) return;
    node.currentPopulation--;
    if (node.currentPopulation === 0) {
      node.extinctionTick = tick;
    }
  }

  getActiveCladeCount(): number {
    let count = 0;
    for (const clade of this.clades.values()) {
      if (clade.currentPopulation > 0) {
        count++;
      }
    }
    return count;
  }

  getClades(): CladeNode[] {
    const result: CladeNode[] = [];
    for (const clade of this.clades.values()) {
      result.push({
        id: clade.id,
        parentId: clade.parentId,
        diet: clade.diet,
        birthTick: clade.birthTick,
        foundingGeneration: clade.foundingGeneration,
        extinctionTick: clade.extinctionTick,
        currentPopulation: clade.currentPopulation,
        peakPopulation: clade.peakPopulation,
        totalBorn: clade.totalBorn,
        divergenceReason: clade.divergenceReason,
        divergenceDistance: clade.divergenceDistance,
        founderTraits: cloneTraits(clade.founderTraits),
      });
    }
    result.sort((a, b) => a.id - b.id);
    return result;
  }

  exportState(): { nextCladeId: number; clades: SerializedClade[] } {
    const serialized: SerializedClade[] = [];
    for (const clade of this.clades.values()) {
      serialized.push({
        id: clade.id,
        parentId: clade.parentId,
        diet: clade.diet,
        birthTick: clade.birthTick,
        foundingGeneration: clade.foundingGeneration,
        extinctionTick: clade.extinctionTick,
        currentPopulation: clade.currentPopulation,
        peakPopulation: clade.peakPopulation,
        totalBorn: clade.totalBorn,
        divergenceReason: clade.divergenceReason,
        divergenceDistance: clade.divergenceDistance,
        founderTraits: cloneTraits(clade.founderTraits),
        founderWeights: Array.from(clade.founderWeights),
      });
    }
    serialized.sort((a, b) => a.id - b.id);
    return { nextCladeId: this.nextCladeId, clades: serialized };
  }

  importState(nextCladeId: number, clades: readonly SerializedClade[]): void {
    this.nextCladeId = nextCladeId;
    this.clades.clear();
    for (const c of clades) {
      this.clades.set(c.id, {
        id: c.id,
        parentId: c.parentId,
        diet: c.diet,
        birthTick: c.birthTick,
        foundingGeneration: c.foundingGeneration ?? 0,
        extinctionTick: c.extinctionTick,
        currentPopulation: c.currentPopulation,
        peakPopulation: c.peakPopulation,
        totalBorn: c.totalBorn ?? c.peakPopulation,
        divergenceReason: c.divergenceReason ?? (c.parentId === null ? 'root' : 'traits'),
        divergenceDistance: c.divergenceDistance ?? 0,
        founderTraits: cloneTraits(c.founderTraits),
        founderWeights: new Float32Array(c.founderWeights),
      });
    }
  }

  private insertClade(
    parentId: number | null,
    founder: Genome,
    tick: number,
    foundingGeneration: number,
    initialPopulation: number,
    divergenceReason: DivergenceReason,
    divergenceDistance: number,
  ): number {
    this.pruneIfNeeded();
    const id = this.nextCladeId++;
    this.clades.set(id, {
      id,
      parentId,
      diet: founder.diet,
      birthTick: tick,
      foundingGeneration,
      extinctionTick: null,
      currentPopulation: initialPopulation,
      peakPopulation: initialPopulation,
      totalBorn: initialPopulation,
      divergenceReason,
      divergenceDistance,
      founderTraits: cloneTraits(founder.traits),
      founderWeights: new Float32Array(founder.weights),
    });
    return id;
  }

  private pruneIfNeeded(): void {
    while (this.clades.size >= this.maxClades) {
      const victimId = this.findLowestValueExtinctLeaf();
      if (victimId === null) {
        return;
      }
      this.clades.delete(victimId);
    }
  }

  private findLowestValueExtinctLeaf(): number | null {
    const hasChildren = new Set<number>();
    for (const clade of this.clades.values()) {
      if (clade.parentId !== null) {
        hasChildren.add(clade.parentId);
      }
    }

    let best: InternalClade | null = null;
    for (const clade of this.clades.values()) {
      if (clade.currentPopulation > 0 || hasChildren.has(clade.id)) {
        continue;
      }
      if (!best || this.comparePrunePriority(clade, best) < 0) {
        best = clade;
      }
    }
    return best ? best.id : null;
  }

  private comparePrunePriority(a: InternalClade, b: InternalClade): number {
    if (a.peakPopulation !== b.peakPopulation) {
      return a.peakPopulation - b.peakPopulation;
    }
    const lifeA = (a.extinctionTick ?? a.birthTick) - a.birthTick;
    const lifeB = (b.extinctionTick ?? b.birthTick) - b.birthTick;
    if (lifeA !== lifeB) {
      return lifeA - lifeB;
    }
    return a.id - b.id;
  }
}
