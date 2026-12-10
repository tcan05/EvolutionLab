import { describe, expect, it } from 'vitest';
import { PhylogenyTracker } from '../phylogeny.ts';
import { createRandomGenome } from '../genetics.ts';
import { SeededRng } from '../prng.ts';
import { NN_WEIGHT_COUNT, TRAIT_BOUNDS, type Genome } from '../types.ts';

function cloneGenome(genome: Genome): Genome {
  return {
    diet: genome.diet,
    traits: { ...genome.traits },
    weights: new Float32Array(genome.weights),
  };
}

describe('PhylogenyTracker', () => {
  it('assigns offspring within threshold to parent clade and splits divergent offspring', () => {
    const tracker = new PhylogenyTracker(0.35, 32);
    const founder = createRandomGenome(new SeededRng(10), 'herbivore');
    const rootId = tracker.createRootClade(founder, 0);

    // Identical offspring stays in root clade
    const childId = tracker.registerOffspring(rootId, cloneGenome(founder), 5);
    expect(childId).toBe(rootId);

    // Strongly diverged offspring creates a child clade
    const diverged: Genome = {
      diet: 'herbivore',
      traits: {
        speed: TRAIT_BOUNDS.speed.max,
        size: TRAIT_BOUNDS.size.max,
        visionRange: TRAIT_BOUNDS.visionRange.max,
        energyEfficiency: TRAIT_BOUNDS.energyEfficiency.min,
        mutationRate: TRAIT_BOUNDS.mutationRate.max,
        mutationStrength: TRAIT_BOUNDS.mutationStrength.max,
      },
      weights: new Float32Array(NN_WEIGHT_COUNT).fill(3.5),
    };
    const speciatedId = tracker.registerOffspring(rootId, diverged, 12, 3);
    expect(speciatedId).not.toBe(rootId);

    const clades = tracker.getClades();
    expect(clades).toHaveLength(2);
    const newClade = clades.find((c) => c.id === speciatedId)!;
    expect(newClade.parentId).toBe(rootId);
    expect(newClade.birthTick).toBe(12);
    expect(newClade.foundingGeneration).toBe(3);
    expect(newClade.currentPopulation).toBe(1);
    expect(newClade.peakPopulation).toBe(1);
    expect(newClade.totalBorn).toBe(1);
    expect(newClade.divergenceReason).toBe('traits');
    expect(newClade.divergenceDistance).toBeGreaterThan(0.35);
  });

  it('automatically speciates when diet flips even if traits are identical', () => {
    const tracker = new PhylogenyTracker(0.99, 32);
    const founder = createRandomGenome(new SeededRng(11), 'herbivore');
    const rootId = tracker.createRootClade(founder, 0);

    const flipped = cloneGenome(founder);
    flipped.diet = 'carnivore';
    const childId = tracker.registerOffspring(rootId, flipped, 4);

    expect(childId).not.toBe(rootId);
    const child = tracker.getClades().find((c) => c.id === childId)!;
    expect(child.diet).toBe('carnivore');
    expect(child.parentId).toBe(rootId);
  });

  it('records extinction tick when population reaches zero', () => {
    const tracker = new PhylogenyTracker(0.35, 32);
    const founder = createRandomGenome(new SeededRng(12), 'herbivore');
    const rootId = tracker.createRootClade(founder, 0);

    tracker.recordDeath(rootId, 25);
    const node = tracker.getClades()[0];
    expect(node.currentPopulation).toBe(0);
    expect(node.extinctionTick).toBe(25);
  });

  it('prunes lowest-peak extinct leaf clades to enforce maxClades without dropping living clades', () => {
    const tracker = new PhylogenyTracker(0.01, 3);
    const base = createRandomGenome(new SeededRng(13), 'herbivore');
    const rootId = tracker.createRootClade(base, 0);

    // Create 2 extinct leaf clades with different peak populations
    const g1 = createRandomGenome(new SeededRng(14), 'herbivore');
    const g2 = createRandomGenome(new SeededRng(15), 'herbivore');
    const c1 = tracker.registerOffspring(rootId, g1, 1);
    const c2 = tracker.registerOffspring(rootId, g2, 2);
    tracker.registerOffspring(c2, cloneGenome(g2), 3); // c2 peak = 2
    tracker.recordDeath(c1, 4); // c1 extinct, peak = 1 (lowest!)
    tracker.recordDeath(c2, 5);
    tracker.recordDeath(c2, 6); // c2 extinct, peak = 2

    // Trigger a 4th clade -> should prune c1 (lowest peak extinct leaf)
    const c3 = tracker.registerOffspring(rootId, createRandomGenome(new SeededRng(16), 'herbivore'), 7);

    const ids = tracker.getClades().map((c) => c.id);
    expect(ids).toHaveLength(3);
    expect(ids).toContain(rootId);
    expect(ids).toContain(c2);
    expect(ids).toContain(c3);
    expect(ids).not.toContain(c1);
  });

  it('round-trips full clade state via exportState and importState', () => {
    const tracker = new PhylogenyTracker(0.35, 32);
    const founder = createRandomGenome(new SeededRng(17), 'carnivore');
    const rootId = tracker.createRootClade(founder, 0);
    tracker.registerOffspring(rootId, createRandomGenome(new SeededRng(18), 'carnivore'), 8);

    const exported = tracker.exportState();
    const restored = new PhylogenyTracker(0.35, 32);
    restored.importState(exported.nextCladeId, exported.clades);

    expect(restored.getClades()).toEqual(tracker.getClades());
    expect(restored.getActiveCladeCount()).toBe(tracker.getActiveCladeCount());
  });
});
