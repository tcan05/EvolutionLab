import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../../engine/index.ts';
import {
  EXPERIMENTS,
  computeChamberStats,
  createExperimentEngines,
  evaluateAbVerdict,
  evaluateMilestones,
  getDefaultVariables,
} from '../experiments.ts';

describe('lab experiments', () => {
  it('defines all 4 curated experiments with default variables and initial engines', () => {
    expect(EXPERIMENTS.map((e) => e.id)).toEqual([
      'metabolic-tradeoffs',
      'predator-prey',
      'allopatric-speciation',
      'ab-controlled',
    ]);

    for (const def of EXPERIMENTS) {
      const vars = getDefaultVariables(def);
      const { primary, secondary } = createExperimentEngines(def.id, vars);
      expect(primary.getRenderView().agentCount).toBeGreaterThan(0);
      if (def.isAb) {
        expect(secondary).not.toBeNull();
        expect(secondary!.getRenderView().agentCount).toBe(primary.getRenderView().agentCount);
      } else {
        expect(secondary).toBeNull();
      }
    }
  });

  it('sets up Allopatric Speciation with a central barrier wall and opposing spatial gradients', () => {
    const def = EXPERIMENTS.find((e) => e.id === 'allopatric-speciation')!;
    const { primary } = createExperimentEngines('allopatric-speciation', getDefaultVariables(def));

    const obstacles = primary.getObstacles();
    expect(obstacles).toHaveLength(1);
    const env = primary.getEnvironment();
    expect(env.temperatureGradient).toBeLessThan(0);
    expect(env.foodGradient).toBeGreaterThan(0);

    const chambers = computeChamberStats(
      primary.getRenderView(),
      primary.getConfig().arenaWidth * 0.5,
    );
    expect(chambers.westCount).toBeGreaterThan(0);
    expect(chambers.eastCount).toBeGreaterThan(0);

    // Ancestral cohort begins with 2 roots (herbivore + carnivore), then branches on reproduction
    expect(primary.getPhylogeny()).toHaveLength(2);
    primary.step(1800);
    const cladesAfter = primary.getPhylogeny();
    expect(cladesAfter.some((c) => c.parentId !== null)).toBe(true);
  });

  it('triggers milestones deterministically as simulations advance and evaluates A/B verdicts', () => {
    const def1 = EXPERIMENTS.find((e) => e.id === 'metabolic-tradeoffs')!;
    const { primary } = createExperimentEngines('metabolic-tradeoffs', getDefaultVariables(def1));
    const initial = evaluateMilestones('metabolic-tradeoffs', {
      primary,
      secondary: null,
      previous: {},
    });
    expect(Object.keys(initial)).toHaveLength(0);

    primary.step(420);
    const afterRun = evaluateMilestones('metabolic-tradeoffs', {
      primary,
      secondary: null,
      previous: initial,
    });
    expect(Object.keys(afterRun).length).toBeGreaterThanOrEqual(1);

    const defAb = EXPERIMENTS.find((e) => e.id === 'ab-controlled')!;
    const { primary: ctrlA, secondary: ctrlB } = createExperimentEngines(
      'ab-controlled',
      getDefaultVariables(defAb),
    );
    ctrlA.step(400);
    ctrlB!.step(400);
    const verdict = evaluateAbVerdict(ctrlA, ctrlB!, 'mutation');
    expect(verdict.ready).toBe(true);
    expect(verdict.summary.length).toBeGreaterThan(10);
  });

  it('does not award trait-shift on total extinction and reports extinction explicitly in A/B verdicts', () => {
    const starving = new SimulationEngine({
      seed: 101,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
      telemetryIntervalTicks: 20,
    });
    starving.spawnAgent({ x: 200, y: 200, energy: 1 });
    starving.setEnvironment({ temperature: 0.99 });
    starving.step(160);
    expect(starving.getRenderView().agentCount).toBe(0);
    const milestones = evaluateMilestones('metabolic-tradeoffs', {
      primary: starving,
      secondary: null,
      previous: {},
    });
    expect(milestones['trait-shift']).toBeUndefined();

    const ctrlA = new SimulationEngine({
      seed: 404,
      initialHerbivores: 48,
      initialCarnivores: 6,
      initialFood: 120,
      foodBaseRegenPerSecond: 14,
      telemetryIntervalTicks: 20,
    });
    const ctrlB = new SimulationEngine({
      seed: 404,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
      telemetryIntervalTicks: 20,
    });
    ctrlB.spawnAgent({ x: 200, y: 200, energy: 1 });
    ctrlB.setEnvironment({ temperature: 0.99 });
    ctrlA.step(160);
    ctrlB.step(160);
    expect(ctrlA.getRenderView().agentCount).toBeGreaterThan(0);
    expect(ctrlB.getRenderView().agentCount).toBe(0);
    const extVerdict = evaluateAbVerdict(ctrlA, ctrlB, 'climate');
    expect(extVerdict.ready).toBe(true);
    expect(extVerdict.headline).toContain('Group B went extinct');
  });
});
