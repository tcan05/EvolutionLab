import { AgentPool, emptyTraits } from './agent-pool.ts';
import { processFeedingStep, processPredationStep, type EcologyContext } from './ecology.ts';
import {
  clampTraits,
  computeEffectiveMaxSpeed,
  computeGeneticDistance,
  computeLocalTemperature,
  computeMaxEnergy,
  computeMetabolicCostPerSecond,
  computeSenescenceMultiplier,
  createRandomGenome,
  reproduceGenome,
} from './genetics.ts';
import {
  clamp,
  constrainPointToArena,
  normalizeAngleDelta,
  type MutablePoint,
} from './geometry.ts';
import { forwardPass } from './neural-net.ts';
import { PhylogenyTracker } from './phylogeny.ts';
import { SeededRng } from './prng.ts';
import { ResourcePool } from './resource-pool.ts';
import { populateSensoryInputs } from './sensory.ts';
import { SpatialHashGrid } from './spatial-grid.ts';
import { TelemetryBuffer, buildTelemetrySample } from './telemetry.ts';
import {
  DIET_CARNIVORE,
  DIET_HERBIVORE,
  FIXED_DT,
  NN_HIDDEN_COUNT,
  NN_INPUT_COUNT,
  NN_OUTPUT_COUNT,
  NN_WEIGHT_COUNT,
  TRAIT_BOUNDS,
  TRAIT_NAMES,
  createDefaultConfig,
  type AgentSnapshot,
  type BrainActivations,
  type CladeNode,
  type DietType,
  type EnvironmentState,
  type Genome,
  type Obstacle,
  type PhysicalTraits,
  type RenderView,
  type RuntimeConfigPatch,
  type SimulationConfig,
  type SimulationSnapshot,
  type SpawnAgentParams,
  type TelemetrySample,
} from './types.ts';

const MAX_TURN_RATE = Math.PI * 2.5;
const MATE_SEARCH_BUFFER = 16;

/**
 * Headless deterministic evolution simulation engine backed by dense SoA typed pools.
 * Exposes a single deep module interface with zero React or DOM dependencies.
 */
export class SimulationEngine {
  private config!: SimulationConfig;
  private rng!: SeededRng;
  private tick = 0;
  private nextAgentId = 1;
  private nextObstacleId = 1;
  private birthsSinceLastSample = 0;
  private deathsSinceLastSample = 0;

  private environment: EnvironmentState = {
    temperature: 0.5,
    foodRegenMultiplier: 1,
    mutationRateMultiplier: 1,
    mutationStrengthMultiplier: 1,
    temperatureGradient: 0,
    foodGradient: 0,
    senescenceEnabled: false,
    carrionEnabled: false,
  };
  private obstacles: Obstacle[] = [];

  private agents!: AgentPool;
  private resources!: ResourcePool;
  private agentGrid!: SpatialHashGrid;
  private phylogeny!: PhylogenyTracker;
  private telemetry!: TelemetryBuffer;

  private readonly nnInputs = new Float32Array(NN_INPUT_COUNT);
  private readonly nnHidden = new Float32Array(NN_HIDDEN_COUNT);
  private readonly nnOutputs = new Float32Array(NN_OUTPUT_COUNT);
  private readonly watchedInputs = new Float32Array(NN_INPUT_COUNT);
  private readonly watchedHidden = new Float32Array(NN_HIDDEN_COUNT);
  private readonly watchedOutputs = new Float32Array(NN_OUTPUT_COUNT);
  private watchedAgentId: number | null = null;
  private hasWatchedBrain = false;
  private baselineTelemetry: TelemetrySample | null = null;
  private queryScratch!: Int32Array;
  private readonly posScratch: MutablePoint = { x: 0, y: 0 };
  private readonly traitsScratchA = emptyTraits();
  private readonly traitsScratchB = emptyTraits();

  constructor(configOverrides?: Partial<SimulationConfig>) {
    this.reset(configOverrides);
  }

  reset(configOverrides?: Partial<SimulationConfig>): void {
    this.config = createDefaultConfig(configOverrides ?? this.config);
    this.rng = new SeededRng(this.config.seed);
    this.tick = 0;
    this.nextAgentId = 1;
    this.nextObstacleId = 1;
    this.birthsSinceLastSample = 0;
    this.deathsSinceLastSample = 0;
    this.environment = {
      temperature: 0.5,
      foodRegenMultiplier: 1,
      mutationRateMultiplier: 1,
      mutationStrengthMultiplier: 1,
      temperatureGradient: 0,
      foodGradient: 0,
      senescenceEnabled: this.config.senescenceEnabled,
      carrionEnabled: this.config.carrionEnabled,
    };
    this.obstacles = [];
    this.watchedAgentId = null;
    this.hasWatchedBrain = false;
    this.baselineTelemetry = null;
    this.allocatePools();
    this.populateInitialWorld();
  }

  getConfig(): Readonly<SimulationConfig> {
    return { ...this.config };
  }

  getEnvironment(): Readonly<EnvironmentState> {
    return { ...this.environment };
  }

  setEnvironment(patch: Partial<EnvironmentState>): void {
    if (patch.temperature !== undefined) {
      this.environment.temperature = clamp(patch.temperature, 0, 1);
    }
    if (patch.foodRegenMultiplier !== undefined) {
      this.environment.foodRegenMultiplier = Math.max(0, patch.foodRegenMultiplier);
    }
    if (patch.mutationRateMultiplier !== undefined) {
      this.environment.mutationRateMultiplier = clamp(patch.mutationRateMultiplier, 0.1, 5);
    }
    if (patch.mutationStrengthMultiplier !== undefined) {
      this.environment.mutationStrengthMultiplier = clamp(patch.mutationStrengthMultiplier, 0.1, 5);
    }
    if (patch.temperatureGradient !== undefined) {
      this.environment.temperatureGradient = clamp(patch.temperatureGradient, -0.5, 0.5);
    }
    if (patch.foodGradient !== undefined) {
      this.environment.foodGradient = clamp(patch.foodGradient, -1, 1);
    }
    if (patch.senescenceEnabled !== undefined) {
      this.environment.senescenceEnabled = patch.senescenceEnabled;
      this.config.senescenceEnabled = patch.senescenceEnabled;
    }
    if (patch.carrionEnabled !== undefined) {
      this.environment.carrionEnabled = patch.carrionEnabled;
      this.config.carrionEnabled = patch.carrionEnabled;
    }
  }

  updateRuntimeConfig(patch: RuntimeConfigPatch): void {
    if (patch.reproductionMode !== undefined) {
      this.config.reproductionMode = patch.reproductionMode;
    }
    if (patch.dietMutationChance !== undefined) {
      this.config.dietMutationChance = clamp(patch.dietMutationChance, 0, 0.25);
    }
    if (patch.allowCarnivoreCannibalism !== undefined) {
      this.config.allowCarnivoreCannibalism = patch.allowCarnivoreCannibalism;
    }
    if (patch.speciationThreshold !== undefined) {
      const next = clamp(patch.speciationThreshold, 0.05, 0.9);
      this.config.speciationThreshold = next;
      this.phylogeny.setSpeciationThreshold(next);
    }
    if (patch.matingCompatibilityThreshold !== undefined) {
      this.config.matingCompatibilityThreshold = clamp(
        patch.matingCompatibilityThreshold,
        0.05,
        1.0,
      );
    }
  }

  addObstacle(rect: Omit<Obstacle, 'id'>): Obstacle {
    const obstacle: Obstacle = { id: this.nextObstacleId++, ...rect };
    this.obstacles.push(obstacle);
    for (let i = 0; i < this.agents.count; i++) {
      this.constrainAgentPosition(i);
    }
    return { ...obstacle };
  }

  removeObstacle(id: number): boolean {
    const idx = this.obstacles.findIndex((o) => o.id === id);
    if (idx === -1) return false;
    this.obstacles.splice(idx, 1);
    return true;
  }

  clearObstacles(): void {
    this.obstacles.length = 0;
  }

  getObstacles(): readonly Obstacle[] {
    return this.obstacles.map((o) => ({ ...o }));
  }

  spawnFood(x: number, y: number, energy = this.config.foodEnergy): boolean {
    return this.resources.spawnFood(x, y, energy, this.obstacles);
  }

  spawnCarrion(x: number, y: number, energy: number): boolean {
    return this.resources.spawnCarrion(x, y, energy, this.obstacles);
  }

  spawnAgent(params?: SpawnAgentParams): number | null {
    if (this.agents.count >= this.config.maxAgents) return null;

    const diet: DietType = params?.genome?.diet ?? params?.diet ?? 'herbivore';
    const genome: Genome = params?.genome
      ? {
          diet,
          traits: clampTraits(params.genome.traits),
          weights: new Float32Array(params.genome.weights),
        }
      : createRandomGenome(this.rng, diet);

    const size = genome.traits.size;
    const maxEnergy = computeMaxEnergy(size);
    const x = params?.x ?? this.rng.nextRange(size, this.config.arenaWidth - size);
    const y = params?.y ?? this.rng.nextRange(size, this.config.arenaHeight - size);
    const heading = params?.heading ?? this.rng.nextRange(-Math.PI, Math.PI);
    const energy = clamp(params?.energy ?? maxEnergy * 0.65, 1, maxEnergy);
    const generation = params?.generation ?? 0;

    let cladeId = params?.cladeId;
    if (cladeId === undefined) {
      cladeId = this.phylogeny.createRootClade(genome, this.tick, generation);
    } else {
      this.phylogeny.recordBirthInClade(cladeId);
    }

    const idx = this.agents.writeAt(
      this.agents.count++,
      this.nextAgentId++,
      x,
      y,
      heading,
      0,
      energy,
      maxEnergy,
      0,
      generation,
      cladeId,
      0,
      0,
      genome,
    );
    this.constrainAgentPosition(idx);
    return this.agents.id[idx];
  }

  step(ticks = 1): void {
    for (let t = 0; t < ticks; t++) {
      this.stepOneTick();
    }
  }

  getRenderView(): RenderView {
    return {
      tick: this.tick,
      agentCount: this.agents.count,
      agentId: this.agents.id,
      agentX: this.agents.x,
      agentY: this.agents.y,
      agentHeading: this.agents.heading,
      agentSpeed: this.agents.speed,
      agentCurrentSpeed: this.agents.currentSpeed,
      agentSize: this.agents.size,
      agentVisionRange: this.agents.visionRange,
      agentEnergy: this.agents.energy,
      agentMaxEnergy: this.agents.maxEnergy,
      agentDiet: this.agents.diet,
      agentCladeId: this.agents.cladeId,
      agentFocusX: this.agents.focusX,
      agentFocusY: this.agents.focusY,
      agentFocusKind: this.agents.focusKind,
      foodCount: this.resources.foodCount,
      foodX: this.resources.foodX,
      foodY: this.resources.foodY,
      foodEnergy: this.resources.foodEnergy,
      carrionCount: this.resources.carrionCount,
      carrionX: this.resources.carrionX,
      carrionY: this.resources.carrionY,
      carrionEnergy: this.resources.carrionEnergy,
      carrionMaxEnergy: this.resources.carrionMaxEnergy,
      obstacles: this.obstacles,
      environment: this.environment,
    };
  }

  getAgentSnapshot(id: number): AgentSnapshot | null {
    return this.agents.getSnapshotById(id);
  }

  getTelemetry(): TelemetrySample[] {
    return this.telemetry.getAll();
  }

  getLatestTelemetry(): TelemetrySample | null {
    return this.telemetry.getLatest();
  }

  getBaselineTelemetry(): TelemetrySample | null {
    return this.baselineTelemetry;
  }

  getPhylogeny(): CladeNode[] {
    return this.phylogeny.getClades();
  }

  getCladeRepresentativePosition(
    cladeId: number,
  ): { x: number; y: number; agentId: number } | null {
    const a = this.agents;
    let bestIdx = -1;
    let bestEnergy = -1;
    for (let i = 0; i < a.count; i++) {
      if (a.cladeId[i] !== cladeId) continue;
      if (a.energy[i] > bestEnergy) {
        bestEnergy = a.energy[i];
        bestIdx = i;
      }
    }
    if (bestIdx === -1) return null;
    return { x: a.x[bestIdx], y: a.y[bestIdx], agentId: a.id[bestIdx] };
  }

  setWatchedAgent(id: number | null): void {
    this.watchedAgentId = id;
    this.hasWatchedBrain = false;
    if (id === null) return;

    const a = this.agents;
    for (let i = 0; i < a.count; i++) {
      if (a.id[i] !== id) continue;
      this.resources.rebuildFoodGrid();
      this.resources.rebuildCarrionGrid();
      this.rebuildAgentGrid();
      this.senseForAgent(i);
      forwardPass(this.nnInputs, a.weights, this.nnHidden, this.nnOutputs, i * NN_WEIGHT_COUNT);
      this.captureWatchedBrain();
      return;
    }
  }

  getWatchedBrainActivations(): BrainActivations | null {
    if (!this.hasWatchedBrain || this.watchedAgentId === null) return null;
    return {
      inputs: Array.from(this.watchedInputs),
      hidden: Array.from(this.watchedHidden),
      outputs: Array.from(this.watchedOutputs),
    };
  }

  getCladeLiveTraits(cladeId: number): PhysicalTraits | null {
    const a = this.agents;
    let count = 0;
    let speed = 0;
    let size = 0;
    let visionRange = 0;
    let energyEfficiency = 0;
    let mutationRate = 0;
    let mutationStrength = 0;

    for (let i = 0; i < a.count; i++) {
      if (a.cladeId[i] !== cladeId) continue;
      count++;
      speed += a.speed[i];
      size += a.size[i];
      visionRange += a.visionRange[i];
      energyEfficiency += a.energyEfficiency[i];
      mutationRate += a.mutationRate[i];
      mutationStrength += a.mutationStrength[i];
    }

    if (count === 0) return null;
    return {
      speed: speed / count,
      size: size / count,
      visionRange: visionRange / count,
      energyEfficiency: energyEfficiency / count,
      mutationRate: mutationRate / count,
      mutationStrength: mutationStrength / count,
    };
  }

  exportSnapshot(): SimulationSnapshot {
    const phylogenyState = this.phylogeny.exportState();
    return {
      version: 2,
      config: { ...this.config },
      tick: this.tick,
      nextAgentId: this.nextAgentId,
      nextObstacleId: this.nextObstacleId,
      foodRegenAccumulator: this.resources.foodRegenAccumulator,
      birthsSinceLastSample: this.birthsSinceLastSample,
      deathsSinceLastSample: this.deathsSinceLastSample,
      rng: this.rng.getState(),
      environment: { ...this.environment },
      obstacles: this.obstacles.map((o) => ({ ...o })),
      foodPatches: this.resources.foodPatches.map((p) => ({ ...p })),
      agents: this.agents.serialize(),
      foods: this.resources.serializeFood(),
      carrions: this.resources.serializeCarrion(),
      nextCladeId: phylogenyState.nextCladeId,
      clades: phylogenyState.clades,
      telemetry: this.telemetry.exportState(),
      baselineTelemetry: this.baselineTelemetry,
    };
  }

  importSnapshot(snapshot: SimulationSnapshot): void {
    this.config = createDefaultConfig(snapshot.config);
    this.allocatePools();
    this.tick = snapshot.tick;
    this.nextAgentId = snapshot.nextAgentId;
    this.nextObstacleId = snapshot.nextObstacleId;
    this.resources.foodRegenAccumulator = snapshot.foodRegenAccumulator;
    this.birthsSinceLastSample = snapshot.birthsSinceLastSample;
    this.deathsSinceLastSample = snapshot.deathsSinceLastSample;
    this.watchedAgentId = null;
    this.hasWatchedBrain = false;
    this.rng = new SeededRng(this.config.seed);
    this.rng.setState(snapshot.rng);
    const senescenceEnabled =
      snapshot.environment.senescenceEnabled ?? this.config.senescenceEnabled;
    const carrionEnabled =
      snapshot.environment.carrionEnabled ?? this.config.carrionEnabled;
    this.config.senescenceEnabled = senescenceEnabled;
    this.config.carrionEnabled = carrionEnabled;
    this.environment = {
      temperature: snapshot.environment.temperature,
      foodRegenMultiplier: snapshot.environment.foodRegenMultiplier,
      mutationRateMultiplier: snapshot.environment.mutationRateMultiplier ?? 1,
      mutationStrengthMultiplier: snapshot.environment.mutationStrengthMultiplier ?? 1,
      temperatureGradient: snapshot.environment.temperatureGradient ?? 0,
      foodGradient: snapshot.environment.foodGradient ?? 0,
      senescenceEnabled,
      carrionEnabled,
    };
    this.obstacles = snapshot.obstacles.map((o) => ({ ...o }));
    this.resources.foodPatches = snapshot.foodPatches.map((p) => ({ ...p }));
    this.agents.deserialize(snapshot.agents);
    this.resources.deserializeFood(snapshot.foods);
    this.resources.deserializeCarrion(snapshot.carrions ?? []);
    this.phylogeny.importState(snapshot.nextCladeId, snapshot.clades);
    this.telemetry.importState(snapshot.telemetry);
    this.baselineTelemetry = snapshot.baselineTelemetry ?? snapshot.telemetry[0] ?? null;
  }

  private allocatePools(): void {
    const {
      maxAgents,
      maxFood,
      maxCarrion,
      arenaWidth,
      arenaHeight,
      cellSize,
      speciationThreshold,
      maxClades,
      telemetryMaxSamples,
    } = this.config;
    this.agents = new AgentPool(maxAgents);
    this.resources = new ResourcePool(arenaWidth, arenaHeight, cellSize, maxFood, maxCarrion);
    this.agentGrid = new SpatialHashGrid(arenaWidth, arenaHeight, cellSize, maxAgents);
    this.queryScratch = new Int32Array(Math.max(maxAgents, maxFood, maxCarrion));
    this.phylogeny = new PhylogenyTracker(speciationThreshold, maxClades);
    this.telemetry = new TelemetryBuffer(telemetryMaxSamples);
  }

  private populateInitialWorld(): void {
    this.resources.initFoodPatches(this.rng, this.config.foodPatchCount);
    for (let i = 0; i < this.config.initialFood; i++) {
      this.resources.trySpawnRandomFood(
        this.rng,
        this.config.foodPatchiness,
        this.environment.foodGradient,
        this.config.foodEnergy,
        this.obstacles,
      );
    }
    this.spawnInitialCohort('herbivore', this.config.initialHerbivores);
    this.spawnInitialCohort('carnivore', this.config.initialCarnivores);
    this.recordTelemetrySample();
    this.baselineTelemetry = this.telemetry.getLatest();
  }

  private spawnInitialCohort(diet: DietType, requestedCount: number): void {
    const count = Math.min(requestedCount, this.config.maxAgents - this.agents.count);
    if (count <= 0) return;

    const genomes: Genome[] = [];
    const sumTraits = emptyTraits();
    const sumWeights = new Float32Array(NN_WEIGHT_COUNT);

    for (let i = 0; i < count; i++) {
      const genome = createRandomGenome(this.rng, diet);
      genomes.push(genome);
      for (let t = 0; t < TRAIT_NAMES.length; t++) {
        const key = TRAIT_NAMES[t];
        sumTraits[key] += genome.traits[key];
      }
      for (let w = 0; w < NN_WEIGHT_COUNT; w++) {
        sumWeights[w] += genome.weights[w];
      }
    }

    for (let t = 0; t < TRAIT_NAMES.length; t++) {
      const key = TRAIT_NAMES[t];
      sumTraits[key] /= count;
    }
    for (let w = 0; w < NN_WEIGHT_COUNT; w++) {
      sumWeights[w] /= count;
    }

    const centroidGenome: Genome = {
      diet,
      traits: clampTraits(sumTraits),
      weights: sumWeights,
    };
    const rootCladeId = this.phylogeny.createRootClade(centroidGenome, this.tick, 0, 0);

    for (let i = 0; i < count; i++) {
      this.spawnAgent({ diet, genome: genomes[i], cladeId: rootCladeId });
    }
  }

  private stepOneTick(): void {
    this.tick++;
    this.resources.regenerateFood(
      FIXED_DT,
      this.config.foodBaseRegenPerSecond,
      this.environment.foodRegenMultiplier,
      this.rng,
      this.config.foodPatchiness,
      this.environment.foodGradient,
      this.config.foodEnergy,
      this.obstacles,
    );
    if (this.resources.carrionCount > 0) {
      this.resources.decayAndCompactCarrion(FIXED_DT, this.config.carrionDecayPerSecond);
      this.resources.rebuildCarrionGrid();
    }
    this.resources.rebuildFoodGrid();
    this.rebuildAgentGrid();

    const preTickCount = this.agents.count;
    this.agents.wantReproduce.fill(0, 0, preTickCount);
    this.agents.killedByPredator.fill(0, 0, preTickCount);

    for (let i = 0; i < preTickCount; i++) {
      this.updateAgent(i);
    }

    this.rebuildAgentGrid();
    const ecologyCtx = this.buildEcologyContext();
    processFeedingStep(ecologyCtx);
    this.resources.compactDeadFood();
    this.resources.compactDeadCarrion();
    processPredationStep(ecologyCtx, preTickCount);
    this.processReproduction(preTickCount);
    this.compactDeadAgents();
    this.enforcePopulationFloor();

    if (
      this.config.telemetryIntervalTicks > 0 &&
      this.tick % this.config.telemetryIntervalTicks === 0
    ) {
      this.recordTelemetrySample();
    }
  }

  private rebuildAgentGrid(): void {
    this.agentGrid.clear();
    for (let i = 0; i < this.agents.count; i++) {
      this.agentGrid.insert(i, this.agents.x[i], this.agents.y[i]);
    }
  }

  private updateAgent(i: number): void {
    const a = this.agents;
    a.ageTicks[i]++;
    if (a.attackCooldown[i] > 0) a.attackCooldown[i] = Math.max(0, a.attackCooldown[i] - FIXED_DT);
    if (a.reproduceCooldown[i] > 0) {
      a.reproduceCooldown[i] = Math.max(0, a.reproduceCooldown[i] - FIXED_DT);
    }

    this.senseForAgent(i);
    forwardPass(this.nnInputs, a.weights, this.nnHidden, this.nnOutputs, i * NN_WEIGHT_COUNT);
    a.mem0[i] = a.mem0[i] * 0.85 + this.nnHidden[0] * 0.15;
    a.mem1[i] = a.mem1[i] * 0.85 + this.nnHidden[1] * 0.15;

    if (a.id[i] === this.watchedAgentId) {
      this.captureWatchedBrain();
    }

    const turnRate = this.nnOutputs[0] * MAX_TURN_RATE;
    const heading = normalizeAngleDelta(a.heading[i] + turnRate * FIXED_DT);
    const thrust = this.nnOutputs[1];
    const effMax = computeEffectiveMaxSpeed(a.speed[i], a.energyEfficiency[i]);
    const lungeOut = this.nnOutputs[3];
    const isLunging = lungeOut > 0.55 && a.energy[i] > a.maxEnergy[i] * 0.2;
    const lungeMult = isLunging
      ? 1 + ((lungeOut - 0.55) / 0.45) * (a.diet[i] === DIET_CARNIVORE ? 0.46 : 0.36)
      : 1;
    const actualSpeed = effMax * thrust * lungeMult;

    this.posScratch.x = a.x[i] + Math.cos(heading) * actualSpeed * FIXED_DT;
    this.posScratch.y = a.y[i] + Math.sin(heading) * actualSpeed * FIXED_DT;
    constrainPointToArena(
      this.posScratch,
      a.size[i],
      this.obstacles,
      this.config.arenaWidth,
      this.config.arenaHeight,
    );

    a.x[i] = this.posScratch.x;
    a.y[i] = this.posScratch.y;
    a.heading[i] = heading;
    a.currentSpeed[i] = actualSpeed;

    a.readTraitsInto(i, this.traitsScratchA);
    const localTemp = computeLocalTemperature(
      a.x[i],
      this.config.arenaWidth,
      this.environment.temperature,
      this.environment.temperatureGradient,
    );
    let costPerSec = computeMetabolicCostPerSecond(this.traitsScratchA, actualSpeed, localTemp);
    if (this.environment.senescenceEnabled) {
      costPerSec *= computeSenescenceMultiplier(a.ageTicks[i], this.config.senescenceAgeTicks);
    }
    a.energy[i] -= costPerSec * FIXED_DT;

    if (
      this.nnOutputs[2] >= 0.5 &&
      a.energy[i] >= a.maxEnergy[i] * this.config.reproductionEnergyRatio &&
      a.reproduceCooldown[i] <= 0
    ) {
      a.wantReproduce[i] = 1;
    }
  }

  private senseForAgent(i: number): void {
    populateSensoryInputs(i, {
      agents: this.agents,
      agentGrid: this.agentGrid,
      foodCount: this.resources.foodCount,
      foodX: this.resources.foodX,
      foodY: this.resources.foodY,
      foodEnergy: this.resources.foodEnergy,
      foodGrid: this.resources.foodGrid,
      carrionCount: this.resources.carrionCount,
      carrionX: this.resources.carrionX,
      carrionY: this.resources.carrionY,
      carrionEnergy: this.resources.carrionEnergy,
      carrionGrid: this.resources.carrionGrid,
      obstacles: this.obstacles,
      arenaWidth: this.config.arenaWidth,
      arenaHeight: this.config.arenaHeight,
      temperature: this.environment.temperature,
      temperatureGradient: this.environment.temperatureGradient,
      allowCarnivoreCannibalism: this.config.allowCarnivoreCannibalism,
      queryScratch: this.queryScratch,
      nnInputs: this.nnInputs,
    });
  }

  private buildEcologyContext(): EcologyContext {
    return {
      agents: this.agents,
      agentGrid: this.agentGrid,
      resources: this.resources,
      obstacles: this.obstacles,
      queryScratch: this.queryScratch,
      allowCarnivoreCannibalism: this.config.allowCarnivoreCannibalism,
      predationTransferEfficiency: this.config.predationTransferEfficiency,
      attackCooldownSeconds: this.config.attackCooldownSeconds,
      carrionEnabled: this.environment.carrionEnabled,
    };
  }

  private processReproduction(preTickCount: number): void {
    const a = this.agents;
    const mateSearchRadius = TRAIT_BOUNDS.size.max * 2 + MATE_SEARCH_BUFFER;

    for (let i = 0; i < preTickCount; i++) {
      if (a.count >= this.config.maxAgents) break;
      if (a.energy[i] <= 0 || a.wantReproduce[i] === 0 || a.reproduceCooldown[i] > 0) continue;
      if (a.energy[i] < a.maxEnergy[i] * this.config.reproductionEnergyRatio) continue;

      if (this.config.reproductionMode === 'asexual') {
        this.spawnOffspring(i, null);
        continue;
      }

      const mate = this.findCompatibleMate(i, preTickCount, mateSearchRadius);
      if (mate !== -1) {
        this.spawnOffspring(i, mate);
      }
    }
  }

  private findCompatibleMate(i: number, preTickCount: number, radius: number): number {
    const a = this.agents;
    const ax = a.x[i];
    const ay = a.y[i];
    const hits = this.agentGrid.queryRadiusInto(ax, ay, radius, a.x, a.y, this.queryScratch);

    a.readTraitsInto(i, this.traitsScratchA);
    const offsetA = i * NN_WEIGHT_COUNT;
    let bestMate = -1;
    let bestDistSq = Infinity;

    for (let k = 0; k < hits; k++) {
      const m = this.queryScratch[k];
      if (
        m === i ||
        m >= preTickCount ||
        a.energy[m] <= 0 ||
        a.wantReproduce[m] === 0 ||
        a.reproduceCooldown[m] > 0 ||
        a.diet[m] !== a.diet[i] ||
        a.energy[m] < a.maxEnergy[m] * this.config.reproductionEnergyRatio
      ) {
        continue;
      }

      const reach = a.size[i] + a.size[m] + MATE_SEARCH_BUFFER;
      const dx = a.x[m] - ax;
      const dy = a.y[m] - ay;
      const dSq = dx * dx + dy * dy;
      if (dSq > reach * reach || dSq >= bestDistSq) continue;

      a.readTraitsInto(m, this.traitsScratchB);
      const dist = computeGeneticDistance(
        this.traitsScratchA,
        a.weights,
        this.traitsScratchB,
        a.weights,
        offsetA,
        m * NN_WEIGHT_COUNT,
      );
      if (dist <= this.config.matingCompatibilityThreshold) {
        bestDistSq = dSq;
        bestMate = m;
      }
    }
    return bestMate;
  }

  private spawnOffspring(parentAIdx: number, parentBIdx: number | null): void {
    const a = this.agents;
    const parentAGenome = a.extractGenomeView(parentAIdx);
    const parentBGenome = parentBIdx !== null ? a.extractGenomeView(parentBIdx) : null;
    const childGenome = reproduceGenome(
      this.rng,
      parentAGenome,
      parentBGenome,
      this.config.dietMutationChance,
      this.environment.mutationRateMultiplier,
      this.environment.mutationStrengthMultiplier,
    );

    const share = this.config.offspringEnergyShare;
    let childEnergy: number;
    let x: number;
    let y: number;
    let generation: number;

    if (parentBIdx !== null) {
      const contribA = a.energy[parentAIdx] * (share * 0.5);
      const contribB = a.energy[parentBIdx] * (share * 0.5);
      a.energy[parentAIdx] -= contribA;
      a.energy[parentBIdx] -= contribB;
      a.reproduceCooldown[parentAIdx] = this.config.reproduceCooldownSeconds;
      a.reproduceCooldown[parentBIdx] = this.config.reproduceCooldownSeconds;
      a.offspringCount[parentAIdx]++;
      a.offspringCount[parentBIdx]++;
      childEnergy = contribA + contribB;
      x = 0.5 * (a.x[parentAIdx] + a.x[parentBIdx]);
      y = 0.5 * (a.y[parentAIdx] + a.y[parentBIdx]);
      generation = Math.max(a.generation[parentAIdx], a.generation[parentBIdx]) + 1;
    } else {
      const contrib = a.energy[parentAIdx] * share;
      a.energy[parentAIdx] -= contrib;
      a.reproduceCooldown[parentAIdx] = this.config.reproduceCooldownSeconds;
      a.offspringCount[parentAIdx]++;
      childEnergy = contrib;
      const offsetAngle = this.rng.nextRange(-Math.PI, Math.PI);
      const offsetDist = a.size[parentAIdx] + childGenome.traits.size + 2;
      x = a.x[parentAIdx] + Math.cos(offsetAngle) * offsetDist;
      y = a.y[parentAIdx] + Math.sin(offsetAngle) * offsetDist;
      generation = a.generation[parentAIdx] + 1;
    }

    const childMaxEnergy = computeMaxEnergy(childGenome.traits.size);
    const cladeId = this.phylogeny.registerOffspring(
      a.cladeId[parentAIdx],
      childGenome,
      this.tick,
      generation,
    );

    const childIdx = a.writeAt(
      a.count++,
      this.nextAgentId++,
      x,
      y,
      this.rng.nextRange(-Math.PI, Math.PI),
      0,
      Math.min(childEnergy, childMaxEnergy),
      childMaxEnergy,
      0,
      generation,
      cladeId,
      0,
      this.config.reproduceCooldownSeconds,
      childGenome,
    );
    this.constrainAgentPosition(childIdx);
    this.birthsSinceLastSample++;
  }

  private compactDeadAgents(): void {
    const a = this.agents;
    for (let i = a.count - 1; i >= 0; i--) {
      if (a.energy[i] > 0) continue;
      if (a.killedByPredator[i] === 0 && this.environment.carrionEnabled) {
        const carrionEnergy = a.maxEnergy[i] * this.config.carrionEnergyRatio;
        this.resources.spawnCarrion(a.x[i], a.y[i], carrionEnergy, this.obstacles);
      }
      if (a.id[i] === this.watchedAgentId) {
        this.watchedAgentId = null;
        this.hasWatchedBrain = false;
      }
      this.phylogeny.recordDeath(a.cladeId[i], this.tick);
      this.deathsSinceLastSample++;
      const last = --a.count;
      if (i !== last) {
        a.copySlot(last, i);
      }
    }
  }

  private captureWatchedBrain(): void {
    this.watchedInputs.set(this.nnInputs);
    this.watchedHidden.set(this.nnHidden);
    this.watchedOutputs.set(this.nnOutputs);
    this.hasWatchedBrain = true;
  }

  private enforcePopulationFloor(): void {
    if (this.config.minPopulationFloor <= 0) return;
    while (
      this.agents.count < this.config.minPopulationFloor &&
      this.agents.count < this.config.maxAgents
    ) {
      this.spawnAgent({ diet: 'herbivore' });
    }
  }

  private recordTelemetrySample(): void {
    const a = this.agents;
    let herbivoreCount = 0;
    let carnivoreCount = 0;
    let genSum = 0;
    for (let i = 0; i < a.count; i++) {
      if (a.diet[i] === DIET_HERBIVORE) herbivoreCount++;
      else carnivoreCount++;
      genSum += a.generation[i];
    }

    this.telemetry.push(
      buildTelemetrySample({
        tick: this.tick,
        agentCount: a.count,
        herbivoreCount,
        carnivoreCount,
        foodCount: this.resources.foodCount,
        birthsSinceLastSample: this.birthsSinceLastSample,
        deathsSinceLastSample: this.deathsSinceLastSample,
        meanGeneration: a.count > 0 ? genSum / a.count : 0,
        activeCladeCount: this.phylogeny.getActiveCladeCount(),
        binCount: this.config.histogramBins,
        traitArrays: a.traitArrays,
      }),
    );
    this.birthsSinceLastSample = 0;
    this.deathsSinceLastSample = 0;
  }

  private constrainAgentPosition(idx: number): void {
    this.posScratch.x = this.agents.x[idx];
    this.posScratch.y = this.agents.y[idx];
    constrainPointToArena(
      this.posScratch,
      this.agents.size[idx],
      this.obstacles,
      this.config.arenaWidth,
      this.config.arenaHeight,
    );
    this.agents.x[idx] = this.posScratch.x;
    this.agents.y[idx] = this.posScratch.y;
  }
}
