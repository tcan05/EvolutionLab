export const FIXED_DT = 1 / 60;
export const FOOD_RADIUS = 3;
export const CARRION_RADIUS = 3.5;

export const DIET_HERBIVORE = 0 as const;
export const DIET_CARNIVORE = 1 as const;

export const FOCUS_NONE = 0 as const;
export const FOCUS_FOOD = 1 as const;
export const FOCUS_PREDATOR = 2 as const;
export const FOCUS_PREY = 3 as const;
export const FOCUS_CARRION = 4 as const;

export const HERBIVORE_FOV_HALF_ARC = (100 * Math.PI) / 180;
export const CARNIVORE_FOV_HALF_ARC = (60 * Math.PI) / 180;

export type DietCode = typeof DIET_HERBIVORE | typeof DIET_CARNIVORE;
export type FocusKind =
  | typeof FOCUS_NONE
  | typeof FOCUS_FOOD
  | typeof FOCUS_PREDATOR
  | typeof FOCUS_PREY
  | typeof FOCUS_CARRION;
export type DietType = 'herbivore' | 'carnivore';
export type ReproductionMode = 'asexual' | 'sexual';
export type DivergenceReason = 'root' | 'traits' | 'neural' | 'diet';

export type TraitName =
  | 'speed'
  | 'size'
  | 'visionRange'
  | 'energyEfficiency'
  | 'mutationRate'
  | 'mutationStrength';

export const TRAIT_NAMES: readonly TraitName[] = [
  'speed',
  'size',
  'visionRange',
  'energyEfficiency',
  'mutationRate',
  'mutationStrength',
];

export const TRAIT_BOUNDS: Record<TraitName, { readonly min: number; readonly max: number }> = {
  speed: { min: 30, max: 220 },
  size: { min: 4, max: 20 },
  visionRange: { min: 40, max: 280 },
  energyEfficiency: { min: 0.1, max: 0.95 },
  mutationRate: { min: 0.01, max: 0.5 },
  mutationStrength: { min: 0.02, max: 0.4 },
};

export const NN_INPUT_COUNT = 12;
export const NN_HIDDEN_COUNT = 12;
export const NN_OUTPUT_COUNT = 4;
export const NN_WEIGHT_COUNT =
  NN_INPUT_COUNT * NN_HIDDEN_COUNT +
  NN_HIDDEN_COUNT +
  NN_HIDDEN_COUNT * NN_OUTPUT_COUNT +
  NN_OUTPUT_COUNT; // 144 + 12 + 48 + 4 = 208

export interface PhysicalTraits {
  speed: number;
  size: number;
  visionRange: number;
  energyEfficiency: number;
  mutationRate: number;
  mutationStrength: number;
}

export interface Genome {
  traits: PhysicalTraits;
  diet: DietType;
  weights: Float32Array;
}

export interface Obstacle {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FoodPatch {
  x: number;
  y: number;
  radius: number;
}

export interface EnvironmentState {
  temperature: number;
  foodRegenMultiplier: number;
  mutationRateMultiplier: number;
  mutationStrengthMultiplier: number;
  temperatureGradient: number;
  foodGradient: number;
  senescenceEnabled: boolean;
  carrionEnabled: boolean;
}

export interface SimulationConfig {
  seed: number;
  arenaWidth: number;
  arenaHeight: number;
  cellSize: number;
  maxAgents: number;
  maxFood: number;
  maxCarrion: number;
  initialHerbivores: number;
  initialCarnivores: number;
  initialFood: number;
  foodBaseRegenPerSecond: number;
  foodEnergy: number;
  foodPatchiness: number;
  foodPatchCount: number;
  reproductionMode: ReproductionMode;
  reproductionEnergyRatio: number;
  offspringEnergyShare: number;
  reproduceCooldownSeconds: number;
  dietMutationChance: number;
  speciationThreshold: number;
  matingCompatibilityThreshold: number;
  maxClades: number;
  predationTransferEfficiency: number;
  attackCooldownSeconds: number;
  allowCarnivoreCannibalism: boolean;
  senescenceEnabled: boolean;
  senescenceAgeTicks: number;
  carrionEnabled: boolean;
  carrionDecayPerSecond: number;
  carrionEnergyRatio: number;
  minPopulationFloor: number;
  telemetryIntervalTicks: number;
  telemetryMaxSamples: number;
  histogramBins: number;
}

export type RuntimeConfigPatch = Pick<
  Partial<SimulationConfig>,
  | 'reproductionMode'
  | 'dietMutationChance'
  | 'allowCarnivoreCannibalism'
  | 'speciationThreshold'
  | 'matingCompatibilityThreshold'
>;

export function createDefaultConfig(overrides?: Partial<SimulationConfig>): SimulationConfig {
  return {
    seed: 42,
    arenaWidth: 1600,
    arenaHeight: 1000,
    cellSize: 64,
    maxAgents: 512,
    maxFood: 600,
    maxCarrion: 300,
    initialHerbivores: 40,
    initialCarnivores: 8,
    initialFood: 180,
    foodBaseRegenPerSecond: 12,
    foodEnergy: 28,
    foodPatchiness: 0.5,
    foodPatchCount: 5,
    reproductionMode: 'asexual',
    reproductionEnergyRatio: 0.72,
    offspringEnergyShare: 0.45,
    reproduceCooldownSeconds: 1.5,
    dietMutationChance: 0,
    speciationThreshold: 0.35,
    matingCompatibilityThreshold: 0.35,
    maxClades: 512,
    predationTransferEfficiency: 0.7,
    attackCooldownSeconds: 0.5,
    allowCarnivoreCannibalism: false,
    senescenceEnabled: false,
    senescenceAgeTicks: 2400,
    carrionEnabled: false,
    carrionDecayPerSecond: 1.6,
    carrionEnergyRatio: 0.38,
    minPopulationFloor: 0,
    telemetryIntervalTicks: 30,
    telemetryMaxSamples: 2000,
    histogramBins: 10,
    ...overrides,
  };
}

export interface RenderView {
  readonly tick: number;
  readonly agentCount: number;
  readonly agentId: Int32Array;
  readonly agentX: Float32Array;
  readonly agentY: Float32Array;
  readonly agentHeading: Float32Array;
  readonly agentSpeed: Float32Array;
  readonly agentCurrentSpeed: Float32Array;
  readonly agentSize: Float32Array;
  readonly agentVisionRange: Float32Array;
  readonly agentEnergy: Float32Array;
  readonly agentMaxEnergy: Float32Array;
  readonly agentDiet: Uint8Array;
  readonly agentCladeId: Int32Array;
  readonly agentFocusX: Float32Array;
  readonly agentFocusY: Float32Array;
  readonly agentFocusKind: Uint8Array;
  readonly foodCount: number;
  readonly foodX: Float32Array;
  readonly foodY: Float32Array;
  readonly foodEnergy: Float32Array;
  readonly carrionCount: number;
  readonly carrionX: Float32Array;
  readonly carrionY: Float32Array;
  readonly carrionEnergy: Float32Array;
  readonly carrionMaxEnergy: Float32Array;
  readonly obstacles: readonly Obstacle[];
  readonly environment: Readonly<EnvironmentState>;
}

export interface AgentSnapshot {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly heading: number;
  readonly currentSpeed: number;
  readonly energy: number;
  readonly maxEnergy: number;
  readonly ageTicks: number;
  readonly generation: number;
  readonly cladeId: number;
  readonly offspringCount: number;
  readonly focusKind: FocusKind;
  readonly focusX: number;
  readonly focusY: number;
  readonly genome: Genome;
}

export interface BrainActivations {
  readonly inputs: readonly number[];
  readonly hidden: readonly number[];
  readonly outputs: readonly number[];
}

export interface SpawnAgentParams {
  x?: number;
  y?: number;
  heading?: number;
  energy?: number;
  diet?: DietType;
  genome?: Genome;
  generation?: number;
  cladeId?: number;
}

export interface TraitDistribution {
  readonly min: number;
  readonly max: number;
  readonly mean: number;
  readonly stdDev: number;
  readonly bins: readonly number[];
}

export interface TelemetrySample {
  readonly tick: number;
  readonly totalAgents: number;
  readonly herbivoreCount: number;
  readonly carnivoreCount: number;
  readonly foodCount: number;
  readonly birthsSinceLastSample: number;
  readonly deathsSinceLastSample: number;
  readonly meanGeneration: number;
  readonly activeCladeCount: number;
  readonly traits: Record<TraitName, TraitDistribution>;
}

export interface CladeNode {
  readonly id: number;
  readonly parentId: number | null;
  readonly diet: DietType;
  readonly birthTick: number;
  readonly foundingGeneration: number;
  readonly extinctionTick: number | null;
  readonly currentPopulation: number;
  readonly peakPopulation: number;
  readonly totalBorn: number;
  readonly divergenceReason: DivergenceReason;
  readonly divergenceDistance: number;
  readonly founderTraits: PhysicalTraits;
}

export interface RngState {
  readonly state: number;
  readonly hasSpare: boolean;
  readonly spare: number;
}

export interface SerializedAgent {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly heading: number;
  readonly currentSpeed: number;
  readonly energy: number;
  readonly maxEnergy: number;
  readonly ageTicks: number;
  readonly generation: number;
  readonly cladeId: number;
  readonly offspringCount?: number;
  readonly attackCooldown: number;
  readonly reproduceCooldown: number;
  readonly diet: DietType;
  readonly traits: PhysicalTraits;
  readonly weights: number[];
  readonly memory?: [number, number];
}

export interface SerializedFood {
  readonly x: number;
  readonly y: number;
  readonly energy: number;
}

export interface SerializedCarrion {
  readonly x: number;
  readonly y: number;
  readonly energy: number;
  readonly maxEnergy: number;
}

export interface SerializedClade {
  readonly id: number;
  readonly parentId: number | null;
  readonly diet: DietType;
  readonly birthTick: number;
  readonly foundingGeneration?: number;
  readonly extinctionTick: number | null;
  readonly currentPopulation: number;
  readonly peakPopulation: number;
  readonly totalBorn?: number;
  readonly divergenceReason?: DivergenceReason;
  readonly divergenceDistance?: number;
  readonly founderTraits: PhysicalTraits;
  readonly founderWeights: number[];
}

export interface SimulationSnapshot {
  readonly version: 2;
  readonly config: SimulationConfig;
  readonly tick: number;
  readonly nextAgentId: number;
  readonly nextObstacleId: number;
  readonly foodRegenAccumulator: number;
  readonly birthsSinceLastSample: number;
  readonly deathsSinceLastSample: number;
  readonly rng: RngState;
  readonly environment: EnvironmentState;
  readonly obstacles: Obstacle[];
  readonly foodPatches: FoodPatch[];
  readonly agents: SerializedAgent[];
  readonly foods: SerializedFood[];
  readonly carrions: SerializedCarrion[];
  readonly nextCladeId: number;
  readonly clades: SerializedClade[];
  readonly telemetry: TelemetrySample[];
  readonly baselineTelemetry?: TelemetrySample | null;
}
