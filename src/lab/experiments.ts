import {
  SimulationEngine,
  type RenderView,
  type SimulationConfig,
  type TelemetrySample,
} from '../engine/index.ts';

export type ExperimentId =
  | 'metabolic-tradeoffs'
  | 'predator-prey'
  | 'allopatric-speciation'
  | 'ab-controlled';

export type LabVariableSpec =
  | {
      readonly kind: 'range';
      readonly id: string;
      readonly label: string;
      readonly min: number;
      readonly max: number;
      readonly step: number;
      readonly defaultValue: number;
      readonly format: (value: number) => string;
    }
  | {
      readonly kind: 'choice';
      readonly id: string;
      readonly label: string;
      readonly defaultValue: string;
      readonly options: ReadonlyArray<{ readonly value: string; readonly label: string }>;
    };

export interface MilestoneSpec {
  readonly id: string;
  readonly label: string;
}

export interface ExperimentDefinition {
  readonly id: ExperimentId;
  readonly shortTitle: string;
  readonly title: string;
  readonly isAb: boolean;
  readonly hypothesis: string;
  readonly promptHint: string;
  readonly variables: readonly LabVariableSpec[];
  readonly milestones: readonly MilestoneSpec[];
}

export type VariableValues = Record<string, number | string>;
export type AchievedMilestones = Record<string, number>;

export interface ChamberStats {
  readonly westCount: number;
  readonly eastCount: number;
  readonly westMeanSize: number;
  readonly eastMeanSize: number;
  readonly westMeanSpeed: number;
  readonly eastMeanSpeed: number;
}

export interface AbVerdict {
  readonly ready: boolean;
  readonly headline: string;
  readonly summary: string;
}

export const EXPERIMENTS: readonly ExperimentDefinition[] = [
  {
    id: 'metabolic-tradeoffs',
    shortTitle: '1. Metabolic Trade-Offs',
    title: 'Metabolic Trade-Offs (Speed vs. Efficiency)',
    isAb: false,
    hypothesis:
      'Scarce food penalizes high-speed, high-burn organisms and selects for energy efficiency. Raising food abundance shifts advantage back toward faster foraging.',
    promptHint: 'Compare a scarce run (0.35×) against an abundant run (1.60×) with the same seed.',
    variables: [
      {
        kind: 'range',
        id: 'foodAbundance',
        label: 'Food Abundance',
        min: 0.25,
        max: 2.0,
        step: 0.05,
        defaultValue: 0.35,
        format: (v) => `${v.toFixed(2)}×`,
      },
      {
        kind: 'range',
        id: 'seed',
        label: 'Experiment Seed',
        min: 1,
        max: 999,
        step: 1,
        defaultValue: 101,
        format: (v) => `${Math.round(v)}`,
      },
    ],
    milestones: [
      { id: 'gen-1', label: 'First offspring generation established' },
      { id: 'trait-shift', label: 'Mean efficiency or speed shifted by ≥ 4% vs baseline' },
      { id: 'sustained', label: 'Population survived past tick 360 under resource pressure' },
    ],
  },
  {
    id: 'predator-prey',
    shortTitle: '2. Predator-Prey Cycles',
    title: 'Predator-Prey Arms Race (Lotka-Volterra)',
    isAb: false,
    hypothesis:
      'Introducing carnivores into a dense herbivore population produces coupled boom-and-bust oscillations and selects for faster, wider-vision prey.',
    promptHint: 'Adjust initial predator count or energy transfer efficiency to test ecosystem stability.',
    variables: [
      {
        kind: 'range',
        id: 'initialPredators',
        label: 'Initial Predators',
        min: 4,
        max: 24,
        step: 1,
        defaultValue: 10,
        format: (v) => `${Math.round(v)}`,
      },
      {
        kind: 'range',
        id: 'predationEfficiency',
        label: 'Predation Transfer',
        min: 0.45,
        max: 0.95,
        step: 0.05,
        defaultValue: 0.75,
        format: (v) => `${Math.round(v * 100)}%`,
      },
    ],
    milestones: [
      { id: 'hunt-active', label: 'Predator guild actively reproducing or sustaining energy' },
      { id: 'cycle-shift', label: 'Measurable herbivore-predator ratio oscillation observed' },
      { id: 'arms-race', label: 'Mean speed or vision range shifted vs tick-0 baseline' },
    ],
  },
  {
    id: 'allopatric-speciation',
    shortTitle: '3. Allopatric Speciation',
    title: 'Allopatric Speciation (Geographic Isolation)',
    isAb: false,
    hypothesis:
      'A central barrier splits one population into a hot, food-scarce west chamber and a cool, fertile east chamber, driving divergent lineages on the phylogenetic tree.',
    promptHint: 'Observe the Phylogeny tab and test reducing Climate Contrast to 0.00×.',
    variables: [
      {
        kind: 'range',
        id: 'climateContrast',
        label: 'Climate Contrast',
        min: 0,
        max: 0.45,
        step: 0.03,
        defaultValue: 0.42,
        format: (v) => `±${v.toFixed(2)}`,
      },
      {
        kind: 'range',
        id: 'speciationThreshold',
        label: 'Speciation Threshold',
        min: 0.14,
        max: 0.4,
        step: 0.02,
        defaultValue: 0.18,
        format: (v) => v.toFixed(2),
      },
    ],
    milestones: [
      { id: 'split-chambers', label: 'Isolated west and east populations both active' },
      { id: 'clade-branch', label: 'New child clade diverged from an ancestral lineage' },
      { id: 'chamber-diverge', label: 'West and east mean body size or speed diverged' },
    ],
  },
  {
    id: 'ab-controlled',
    shortTitle: '4. Controlled A/B Trial',
    title: 'Controlled Side-by-Side A/B Experiment',
    isAb: true,
    hypothesis:
      'Two populations started from the exact same seed diverge measurably when only a single environmental parameter differs in Group B.',
    promptHint: 'Switch between Mutation Rate and Climate Shift treatments while sharing one seed.',
    variables: [
      {
        kind: 'choice',
        id: 'treatment',
        label: 'Experimental Treatment',
        defaultValue: 'mutation',
        options: [
          { value: 'mutation', label: 'Mutation (0.5× vs 3.5×)' },
          { value: 'climate', label: 'Climate (0.50 vs 0.90)' },
        ],
      },
      {
        kind: 'range',
        id: 'seed',
        label: 'Shared Seed',
        min: 1,
        max: 999,
        step: 1,
        defaultValue: 404,
        format: (v) => `${Math.round(v)}`,
      },
    ],
    milestones: [
      { id: 'baseline-locked', label: 'Control and Experimental started from identical seed' },
      { id: 'divergence', label: 'Group B diverged in population, clades, or mean traits' },
      { id: 'verdict-ready', label: '360 ticks completed for hypothesis comparison' },
    ],
  },
];

export function getExperimentDef(id: ExperimentId): ExperimentDefinition {
  return EXPERIMENTS.find((e) => e.id === id) ?? EXPERIMENTS[0];
}

export function getDefaultVariables(def: ExperimentDefinition): VariableValues {
  const values: VariableValues = {};
  for (const v of def.variables) {
    values[v.id] = v.defaultValue;
  }
  return values;
}

function numVar(vars: VariableValues, key: string, fallback: number): number {
  const val = vars[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

export function createExperimentEngines(
  id: ExperimentId,
  vars: VariableValues,
): { primary: SimulationEngine; secondary: SimulationEngine | null } {
  if (id === 'metabolic-tradeoffs') {
    const foodAbundance = numVar(vars, 'foodAbundance', 0.35);
    const seed = Math.round(numVar(vars, 'seed', 101));
    const engine = new SimulationEngine({
      seed,
      initialHerbivores: 52,
      initialCarnivores: 0,
      initialFood: Math.round(120 * Math.min(1.5, foodAbundance + 0.2)),
      foodBaseRegenPerSecond: 14,
      reproductionEnergyRatio: 0.68,
      telemetryIntervalTicks: 20,
    });
    engine.setEnvironment({
      foodRegenMultiplier: foodAbundance,
      mutationRateMultiplier: 1.4,
      mutationStrengthMultiplier: 1.2,
    });
    return { primary: engine, secondary: null };
  }

  if (id === 'predator-prey') {
    const initialCarnivores = Math.round(numVar(vars, 'initialPredators', 10));
    const predationEfficiency = numVar(vars, 'predationEfficiency', 0.75);
    const engine = new SimulationEngine({
      seed: 202,
      initialHerbivores: 68,
      initialCarnivores,
      initialFood: 240,
      foodBaseRegenPerSecond: 18,
      predationTransferEfficiency: predationEfficiency,
      reproductionEnergyRatio: 0.7,
      telemetryIntervalTicks: 20,
    });
    return { primary: engine, secondary: null };
  }

  if (id === 'allopatric-speciation') {
    const contrast = numVar(vars, 'climateContrast', 0.42);
    const speciationThreshold = numVar(vars, 'speciationThreshold', 0.18);
    const baseCfg: Partial<SimulationConfig> = {
      seed: 303,
      initialHerbivores: 60,
      initialCarnivores: 6,
      initialFood: 200,
      foodBaseRegenPerSecond: 15,
      foodPatchiness: 0,
      speciationThreshold,
      telemetryIntervalTicks: 20,
    };
    const engine = new SimulationEngine(baseCfg);
    engine.addObstacle({
      x: 800 - 14,
      y: 0,
      width: 28,
      height: 1000,
    });
    engine.setEnvironment({
      temperature: 0.5,
      temperatureGradient: -contrast,
      foodGradient: 0.65,
      mutationRateMultiplier: 1.8,
      mutationStrengthMultiplier: 1.4,
    });
    return { primary: engine, secondary: null };
  }

  // Controlled A/B Experiment
  const treatment = vars.treatment === 'climate' ? 'climate' : 'mutation';
  const seed = Math.round(numVar(vars, 'seed', 404));
  const sharedCfg: Partial<SimulationConfig> = {
    seed,
    initialHerbivores: 48,
    initialCarnivores: 6,
    initialFood: 180,
    foodBaseRegenPerSecond: 13,
    speciationThreshold: 0.26,
    telemetryIntervalTicks: 20,
  };
  const control = new SimulationEngine(sharedCfg);
  const experimental = new SimulationEngine(sharedCfg);

  if (treatment === 'mutation') {
    control.setEnvironment({ mutationRateMultiplier: 0.5, mutationStrengthMultiplier: 0.7 });
    experimental.setEnvironment({ mutationRateMultiplier: 3.5, mutationStrengthMultiplier: 1.8 });
  } else {
    control.setEnvironment({ temperature: 0.5 });
    experimental.setEnvironment({ temperature: 0.9 });
  }

  return { primary: control, secondary: experimental };
}

export function computeChamberStats(view: RenderView, splitX: number): ChamberStats {
  let westCount = 0;
  let eastCount = 0;
  let westSize = 0;
  let eastSize = 0;
  let westSpeed = 0;
  let eastSpeed = 0;

  for (let i = 0; i < view.agentCount; i++) {
    if (view.agentX[i] < splitX) {
      westCount++;
      westSize += view.agentSize[i];
      westSpeed += view.agentSpeed[i];
    } else {
      eastCount++;
      eastSize += view.agentSize[i];
      eastSpeed += view.agentSpeed[i];
    }
  }

  return {
    westCount,
    eastCount,
    westMeanSize: westCount > 0 ? westSize / westCount : 0,
    eastMeanSize: eastCount > 0 ? eastSize / eastCount : 0,
    westMeanSpeed: westCount > 0 ? westSpeed / westCount : 0,
    eastMeanSpeed: eastCount > 0 ? eastSpeed / eastCount : 0,
  };
}

function recordIfNew(
  target: AchievedMilestones,
  id: string,
  condition: boolean,
  tick: number,
): void {
  if (condition && target[id] === undefined) {
    target[id] = tick;
  }
}

export function evaluateMilestones(
  id: ExperimentId,
  ctx: {
    primary: SimulationEngine;
    secondary: SimulationEngine | null;
    previous: AchievedMilestones;
  },
): AchievedMilestones {
  const next: AchievedMilestones = { ...ctx.previous };
  const view = ctx.primary.getRenderView();
  const tick = view.tick;
  const baseline = ctx.primary.getBaselineTelemetry();
  const samples = ctx.primary.getTelemetry();
  const latest: TelemetrySample | null =
    samples.length > 0 ? samples[samples.length - 1] : null;

  if (id === 'metabolic-tradeoffs' && latest && baseline) {
    recordIfNew(next, 'gen-1', latest.meanGeneration >= 0.05, tick);
    const effDelta = Math.abs(
      latest.traits.energyEfficiency.mean - baseline.traits.energyEfficiency.mean,
    );
    const spdRel =
      Math.abs(latest.traits.speed.mean - baseline.traits.speed.mean) /
      Math.max(1, baseline.traits.speed.mean);
    recordIfNew(
      next,
      'trait-shift',
      latest.totalAgents > 0 && (effDelta >= 0.015 || spdRel >= 0.03),
      tick,
    );
    recordIfNew(next, 'sustained', tick >= 360 && view.agentCount > 0, tick);
  } else if (id === 'predator-prey' && latest && baseline) {
    recordIfNew(next, 'hunt-active', tick >= 60 && latest.carnivoreCount > 0, tick);
    let minHerb = baseline.herbivoreCount;
    let maxHerb = baseline.herbivoreCount;
    for (let i = 0; i < samples.length; i++) {
      if (samples[i].herbivoreCount < minHerb) minHerb = samples[i].herbivoreCount;
      if (samples[i].herbivoreCount > maxHerb) maxHerb = samples[i].herbivoreCount;
    }
    recordIfNew(next, 'cycle-shift', maxHerb - minHerb >= 8, tick);
    const spdShift = Math.abs(latest.traits.speed.mean - baseline.traits.speed.mean);
    const visShift = Math.abs(latest.traits.visionRange.mean - baseline.traits.visionRange.mean);
    recordIfNew(next, 'arms-race', latest.totalAgents > 0 && (spdShift >= 3 || visShift >= 4), tick);
  } else if (id === 'allopatric-speciation') {
    const chambers = computeChamberStats(view, ctx.primary.getConfig().arenaWidth * 0.5);
    recordIfNew(next, 'split-chambers', chambers.westCount > 0 && chambers.eastCount > 0, tick);
    const hasChildClade = ctx.primary.getPhylogeny().some((c) => c.parentId !== null);
    recordIfNew(next, 'clade-branch', hasChildClade, tick);
    const sizeGap = Math.abs(chambers.westMeanSize - chambers.eastMeanSize);
    const speedGap = Math.abs(chambers.westMeanSpeed - chambers.eastMeanSpeed);
    recordIfNew(
      next,
      'chamber-diverge',
      chambers.westCount > 0 && chambers.eastCount > 0 && (sizeGap >= 0.8 || speedGap >= 6),
      tick,
    );
  } else if (id === 'ab-controlled' && ctx.secondary) {
    recordIfNew(next, 'baseline-locked', tick >= 1, 0);
    const latestA = ctx.primary.getLatestTelemetry();
    const latestB = ctx.secondary.getLatestTelemetry();
    if (latestA && latestB) {
      const popGap = Math.abs(latestB.totalAgents - latestA.totalAgents);
      const cladeGap = Math.abs(ctx.secondary.getPhylogeny().length - ctx.primary.getPhylogeny().length);
      const spdGap = Math.abs(latestB.traits.speed.mean - latestA.traits.speed.mean);
      const sizeGap = Math.abs(latestB.traits.size.mean - latestA.traits.size.mean);
      recordIfNew(
        next,
        'divergence',
        tick >= 40 && (popGap >= 3 || cladeGap >= 1 || spdGap >= 2 || sizeGap >= 0.3),
        tick,
      );
    }
    recordIfNew(next, 'verdict-ready', tick >= 360, tick);
  }

  return next;
}

export function evaluateAbVerdict(
  control: SimulationEngine,
  experimental: SimulationEngine,
  treatment: string,
): AbVerdict {
  const tick = control.getRenderView().tick;
  const latA = control.getLatestTelemetry();
  const latB = experimental.getLatestTelemetry();

  if (tick < 120 || !latA || !latB) {
    return {
      ready: false,
      headline: 'Collecting comparative baseline',
      summary: 'Run for at least 120 ticks to compare divergence between Group A and Group B.',
    };
  }

  if (latA.totalAgents === 0 || latB.totalAgents === 0) {
    const extinctLabel =
      latA.totalAgents === 0 && latB.totalAgents === 0
        ? 'Both Group A and Group B went extinct'
        : latA.totalAgents === 0
          ? 'Group A went extinct'
          : 'Group B went extinct';
    return {
      ready: true,
      headline: `${extinctLabel} by tick ${tick}`,
      summary: `Group A: ${latA.totalAgents} organisms (${control.getPhylogeny().length} clades) vs Group B: ${latB.totalAgents} organisms (${experimental.getPhylogeny().length} clades).`,
    };
  }

  const cladeDelta = experimental.getPhylogeny().length - control.getPhylogeny().length;
  const sizeDelta = latB.traits.size.mean - latA.traits.size.mean;
  const speedDelta = latB.traits.speed.mean - latA.traits.speed.mean;
  const popDelta = latB.totalAgents - latA.totalAgents;

  if (treatment === 'climate') {
    const direction = sizeDelta < 0 ? 'smaller heat-tolerant' : 'shifted';
    return {
      ready: true,
      headline: `Heat stress shifted Group B (${sizeDelta >= 0 ? '+' : ''}${sizeDelta.toFixed(2)} size, ${popDelta >= 0 ? '+' : ''}${popDelta} pop)`,
      summary: `Under 0.90 ambient heat, Group B evolved ${direction} body profiles compared to Temperate Control.`,
    };
  }

  return {
    ready: true,
    headline: `Mutation divergence (${cladeDelta >= 0 ? '+' : ''}${cladeDelta} clades, ${speedDelta >= 0 ? '+' : ''}${speedDelta.toFixed(1)} speed)`,
    summary: `Higher mutation rate in Group B produced ${experimental.getPhylogeny().length} clades vs ${control.getPhylogeny().length} in Control by tick ${tick}.`,
  };
}
