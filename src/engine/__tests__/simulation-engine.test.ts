import { describe, expect, it } from 'vitest';
import {
  FOCUS_CARRION,
  FOCUS_FOOD,
  FOCUS_NONE,
  FOCUS_PREY,
  NN_HIDDEN_COUNT,
  NN_INPUT_COUNT,
  NN_OUTPUT_COUNT,
  NN_WEIGHT_COUNT,
  SeededRng,
  SimulationEngine,
  createRandomGenome,
  validateSimulationSnapshot,
  type Genome,
  type PhysicalTraits,
} from '../index.ts';

function makeGenome(
  diet: 'herbivore' | 'carnivore',
  traitOverrides?: Partial<PhysicalTraits>,
  weightFill = 0,
): Genome {
  return {
    diet,
    traits: {
      speed: 100,
      size: 10,
      visionRange: 140,
      energyEfficiency: 0.5,
      mutationRate: 0.1,
      mutationStrength: 0.1,
      ...traitOverrides,
    },
    weights: new Float32Array(NN_WEIGHT_COUNT).fill(weightFill),
  };
}

/**
 * Configures output bias weights so turnRate=0, thrust, reproduceImpulse, lungeImpulse match options.
 * Weight layout: [12*13=156 hidden] + [4*(12+1)=52 out]
 */
function makeSteeredGenome(
  diet: 'herbivore' | 'carnivore',
  options: {
    turnBias?: number;
    thrustBias?: number;
    reproduceBias?: number;
    lungeBias?: number;
    traitOverrides?: Partial<PhysicalTraits>;
  },
): Genome {
  const genome = makeGenome(diet, options.traitOverrides, 0);
  const outBase = NN_HIDDEN_COUNT * (NN_INPUT_COUNT + 1);
  const stride = NN_HIDDEN_COUNT + 1;
  genome.weights[outBase + 0 * stride + NN_HIDDEN_COUNT] = options.turnBias ?? 0;
  genome.weights[outBase + 1 * stride + NN_HIDDEN_COUNT] = options.thrustBias ?? 0;
  genome.weights[outBase + 2 * stride + NN_HIDDEN_COUNT] = options.reproduceBias ?? -5;
  genome.weights[outBase + 3 * stride + NN_HIDDEN_COUNT] = options.lungeBias ?? -5;
  return genome;
}

describe('SimulationEngine', () => {
  it('produces bit-for-bit identical states for the same seed and diverges for different seeds', () => {
    const a = new SimulationEngine({ seed: 2026 });
    const b = new SimulationEngine({ seed: 2026 });
    const c = new SimulationEngine({ seed: 2027 });

    a.step(200);
    b.step(200);
    c.step(200);

    const viewA = a.getRenderView();
    const viewB = b.getRenderView();
    const viewC = c.getRenderView();

    expect(viewA.tick).toBe(200);
    expect(viewA.agentCount).toBe(viewB.agentCount);
    expect(viewA.foodCount).toBe(viewB.foodCount);
    expect(Array.from(viewA.agentId.subarray(0, viewA.agentCount))).toEqual(
      Array.from(viewB.agentId.subarray(0, viewB.agentCount)),
    );
    expect(Array.from(viewA.agentX.subarray(0, viewA.agentCount))).toEqual(
      Array.from(viewB.agentX.subarray(0, viewB.agentCount)),
    );
    expect(Array.from(viewA.agentY.subarray(0, viewA.agentCount))).toEqual(
      Array.from(viewB.agentY.subarray(0, viewB.agentCount)),
    );
    expect(Array.from(viewA.agentEnergy.subarray(0, viewA.agentCount))).toEqual(
      Array.from(viewB.agentEnergy.subarray(0, viewB.agentCount)),
    );
    expect(Array.from(viewA.foodX.subarray(0, viewA.foodCount))).toEqual(
      Array.from(viewB.foodX.subarray(0, viewB.foodCount)),
    );
    expect(a.getTelemetry()).toEqual(b.getTelemetry());
    expect(a.getPhylogeny()).toEqual(b.getPhylogeny());

    expect(Array.from(viewA.agentX.subarray(0, viewA.agentCount))).not.toEqual(
      Array.from(viewC.agentX.subarray(0, viewC.agentCount)),
    );
  });

  it('matches uninterrupted run bit-for-bit after JSON snapshot export and import', () => {
    const continuous = new SimulationEngine({ seed: 77 });
    continuous.step(200);

    const split = new SimulationEngine({ seed: 77 });
    split.step(100);
    const serialized = JSON.parse(JSON.stringify(split.exportSnapshot()));

    const resumed = new SimulationEngine();
    resumed.importSnapshot(serialized);
    resumed.step(100);

    const vCont = continuous.getRenderView();
    const vRes = resumed.getRenderView();
    expect(vRes.tick).toBe(vCont.tick);
    expect(vRes.agentCount).toBe(vCont.agentCount);
    expect(Array.from(vRes.agentX.subarray(0, vRes.agentCount))).toEqual(
      Array.from(vCont.agentX.subarray(0, vCont.agentCount)),
    );
    expect(Array.from(vRes.agentEnergy.subarray(0, vRes.agentCount))).toEqual(
      Array.from(vCont.agentEnergy.subarray(0, vCont.agentCount)),
    );
    expect(resumed.getPhylogeny()).toEqual(continuous.getPhylogeny());
    expect(resumed.getTelemetry()).toEqual(continuous.getTelemetry());
  });

  it('drains higher-cost organisms faster, removes starved agents, and marks clade extinction', () => {
    const engine = new SimulationEngine({
      seed: 1,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
    });

    const lowCostId = engine.spawnAgent({
      x: 200,
      y: 200,
      energy: 15,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: -5,
        traitOverrides: { speed: 40, size: 6, visionRange: 50, energyEfficiency: 0.9 },
      }),
    })!;
    const highCostId = engine.spawnAgent({
      x: 600,
      y: 200,
      energy: 15,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: 5,
        traitOverrides: { speed: 210, size: 18, visionRange: 260, energyEfficiency: 0.1 },
      }),
    })!;

    engine.step(60); // 1 second
    const lowSnap = engine.getAgentSnapshot(lowCostId);
    const highSnap = engine.getAgentSnapshot(highCostId);

    expect(lowSnap).not.toBeNull();
    // High-cost either already starved or has strictly lower energy
    if (highSnap !== null) {
      expect(highSnap.energy).toBeLessThan(lowSnap!.energy);
    }

    // Run until all agents starve
    engine.step(1200);
    expect(engine.getRenderView().agentCount).toBe(0);
    const clades = engine.getPhylogeny();
    expect(clades.length).toBe(2);
    expect(clades.every((c) => c.extinctionTick !== null && c.currentPopulation === 0)).toBe(true);
  });

  it('handles predator-prey consumption, energy transfer, attack cooldown, and combat edge check', () => {
    const engine = new SimulationEngine({
      seed: 5,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
      predationTransferEfficiency: 0.7,
      attackCooldownSeconds: 0.5,
    });

    const predatorId = engine.spawnAgent({
      x: 400,
      y: 400,
      heading: 0,
      energy: 50,
      genome: makeSteeredGenome('carnivore', {
        thrustBias: 0,
        traitOverrides: { size: 12, speed: 120 },
      }),
    })!;
    const prey1Id = engine.spawnAgent({
      x: 410,
      y: 400,
      heading: Math.PI,
      energy: 40,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: -5,
        traitOverrides: { size: 10, speed: 60 },
      }),
    })!;
    const prey2Id = engine.spawnAgent({
      x: 412,
      y: 402,
      heading: Math.PI,
      energy: 40,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: -5,
        traitOverrides: { size: 10, speed: 60 },
      }),
    })!;

    engine.step(1);

    const predSnap = engine.getAgentSnapshot(predatorId)!;
    expect(predSnap).not.toBeNull();
    expect(predSnap.energy).toBeGreaterThan(70); // gained ~28 minus tiny tick cost
    // Cooldown prevents killing both adjacent prey in the exact same tick
    const aliveCount = engine.getRenderView().agentCount;
    expect(aliveCount).toBe(2);
    const remainingPrey = engine.getAgentSnapshot(prey1Id) ?? engine.getAgentSnapshot(prey2Id);
    expect(remainingPrey).not.toBeNull();

    // Small, slow carnivore cannot kill a giant, fast herbivore
    engine.reset({
      seed: 6,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
    });
    engine.spawnAgent({
      x: 300,
      y: 300,
      heading: 0,
      energy: 60,
      genome: makeSteeredGenome('carnivore', {
        thrustBias: -5,
        traitOverrides: { size: 5, speed: 40 },
      }),
    });
    const giantPreyId = engine.spawnAgent({
      x: 308,
      y: 300,
      heading: 0,
      energy: 100,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: 4,
        traitOverrides: { size: 18, speed: 200 },
      }),
    })!;

    engine.step(2);
    expect(engine.getAgentSnapshot(giantPreyId)).not.toBeNull();
  });

  it('enforces obstacle collision, food exclusion, and sensory line-of-sight occlusion', () => {
    const engine = new SimulationEngine({
      seed: 9,
      arenaWidth: 400,
      arenaHeight: 300,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 30,
    });

    const wall = engine.addObstacle({ x: 180, y: 0, width: 40, height: 300 });
    const runnerId = engine.spawnAgent({
      x: 165,
      y: 150,
      heading: 0,
      energy: 100,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: 5,
        traitOverrides: { size: 10, speed: 180, visionRange: 250 },
      }),
    })!;

    // Place a food pellet on the far side of the full-height wall
    engine.spawnFood(260, 150, 30);

    // Step 60 ticks: runner collides with wall, stays to the left of x=180
    engine.step(60);
    const snap = engine.getAgentSnapshot(runnerId)!;
    expect(snap.x).toBeLessThanOrEqual(wall.x - snap.genome.traits.size + 0.01);

    // Food generated over ticks must never land inside the obstacle
    const view = engine.getRenderView();
    for (let i = 0; i < view.foodCount; i++) {
      const fx = view.foodX[i];
      const fy = view.foodY[i];
      const inside =
        fx >= wall.x && fx <= wall.x + wall.width && fy >= wall.y && fy <= wall.y + wall.height;
      expect(inside).toBe(false);
    }

    // Verify sensory occlusion specifically: an agent with food-seeking weight turns toward unoccluded food
    // on its right (+Y) rather than closer occluded food straight ahead behind the wall.
    const losEngine = new SimulationEngine({
      seed: 10,
      arenaWidth: 400,
      arenaHeight: 300,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
    });
    losEngine.addObstacle({ x: 180, y: 0, width: 20, height: 220 });

    // Weight hidden[0] = input[0] (foodAngle) -> out[0] = hidden[0] (turnRate)
    const seeker = makeSteeredGenome('herbivore', {
      thrustBias: -5,
      traitOverrides: { visionRange: 250, size: 8, speed: 80 },
    });
    seeker.weights[0] = 3.0; // input[0] -> hidden[0]
    seeker.weights[NN_HIDDEN_COUNT * (NN_INPUT_COUNT + 1)] = 3.0; // hidden[0] -> output[0] (turnRate)

    const seekerId = losEngine.spawnAgent({
      x: 150,
      y: 120,
      heading: 0, // facing +X toward the wall
      energy: 100,
      genome: seeker,
    })!;

    // Closer food at (220, 90) is behind the wall (occluded); visible food at (150, 260) is to the right (+PI/2)
    losEngine.spawnFood(220, 90, 30);
    losEngine.spawnFood(150, 260, 30);

    losEngine.step(1);
    const turned = losEngine.getAgentSnapshot(seekerId)!;
    expect(turned.heading).toBeGreaterThan(0); // steered toward visible food at +Y, not occluded food at -Y
  });

  it('applies Famine foodRegenMultiplier and Climate Shift Bergmann thermal stress', () => {
    const famineEngine = new SimulationEngine({
      seed: 12,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 20,
    });
    famineEngine.setEnvironment({ foodRegenMultiplier: 0 });
    famineEngine.step(120);
    expect(famineEngine.getRenderView().foodCount).toBe(0);

    famineEngine.setEnvironment({ foodRegenMultiplier: 1 });
    famineEngine.step(60);
    expect(famineEngine.getRenderView().foodCount).toBeGreaterThan(0);

    // Hot climate shift drains large organism faster than small organism
    const climateEngine = new SimulationEngine({
      seed: 13,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
    });
    climateEngine.setEnvironment({ temperature: 0.95 });

    const smallId = climateEngine.spawnAgent({
      x: 200,
      y: 200,
      energy: 75,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: -5,
        traitOverrides: { size: 5, speed: 80, visionRange: 100, energyEfficiency: 0.5 },
      }),
    })!;
    const largeId = climateEngine.spawnAgent({
      x: 400,
      y: 200,
      energy: 75,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: -5,
        traitOverrides: { size: 19, speed: 80, visionRange: 100, energyEfficiency: 0.5 },
      }),
    })!;

    climateEngine.step(60);
    const smallSnap = climateEngine.getAgentSnapshot(smallId)!;
    const largeSnap = climateEngine.getAgentSnapshot(largeId)!;
    expect(largeSnap.energy).toBeLessThan(smallSnap.energy);
  });

  it('supports asexual reproduction, sexual reproduction, and reproductive isolation', () => {
    // Asexual
    const asexual = new SimulationEngine({
      seed: 20,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
      reproductionMode: 'asexual',
      reproductionEnergyRatio: 0.6,
    });
    asexual.spawnAgent({
      x: 300,
      y: 300,
      energy: 110,
      genome: makeSteeredGenome('herbivore', { thrustBias: -5, reproduceBias: 5 }),
    });
    asexual.step(1);
    expect(asexual.getRenderView().agentCount).toBe(2);
    const gen1Agent = asexual.getRenderView().agentId[1];
    expect(asexual.getAgentSnapshot(gen1Agent)?.generation).toBe(1);

    // Sexual compatible mates
    const sexual = new SimulationEngine({
      seed: 21,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
      reproductionMode: 'sexual',
      reproductionEnergyRatio: 0.6,
      matingCompatibilityThreshold: 0.35,
    });
    sexual.spawnAgent({
      x: 300,
      y: 300,
      energy: 110,
      genome: makeSteeredGenome('herbivore', { thrustBias: -5, reproduceBias: 5 }),
    });
    sexual.spawnAgent({
      x: 310,
      y: 300,
      energy: 110,
      genome: makeSteeredGenome('herbivore', { thrustBias: -5, reproduceBias: 5 }),
    });
    sexual.step(1);
    expect(sexual.getRenderView().agentCount).toBe(3);

    // Sexual reproductively isolated mates (very distant traits + weights)
    const isolated = new SimulationEngine({
      seed: 22,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
      reproductionMode: 'sexual',
      reproductionEnergyRatio: 0.6,
      matingCompatibilityThreshold: 0.2,
    });
    isolated.spawnAgent({
      x: 300,
      y: 300,
      energy: 110,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: -5,
        reproduceBias: 5,
        traitOverrides: { speed: 30, size: 4, visionRange: 40, energyEfficiency: 0.1 },
      }),
    });
    const distant = makeSteeredGenome('herbivore', {
      thrustBias: -5,
      reproduceBias: 5,
      traitOverrides: { speed: 220, size: 20, visionRange: 280, energyEfficiency: 0.95 },
    });
    distant.weights.fill(3.5);
    distant.weights[NN_WEIGHT_COUNT - 1] = 5;
    isolated.spawnAgent({ x: 310, y: 300, energy: 200, genome: distant });

    isolated.step(1);
    expect(isolated.getRenderView().agentCount).toBe(2);
  });

  it('tracks clade speciation and bounds telemetry ring buffer length', () => {
    const engine = new SimulationEngine({
      seed: 30,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
      speciationThreshold: 0.05,
      telemetryIntervalTicks: 2,
      telemetryMaxSamples: 5,
      reproductionEnergyRatio: 0.5,
      reproduceCooldownSeconds: 0.05,
    });

    engine.spawnAgent({
      x: 400,
      y: 400,
      energy: 115,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: -5,
        reproduceBias: 5,
        traitOverrides: { mutationRate: 0.5, mutationStrength: 0.4 },
      }),
    });

    engine.step(20); // 10 telemetry intervals (> maxSamples=5)

    const telemetry = engine.getTelemetry();
    expect(telemetry).toHaveLength(5);
    expect(telemetry[telemetry.length - 1].tick).toBe(20);
    expect(engine.getPhylogeny().length).toBeGreaterThan(1);
  });

  it('handles 320+ agents for 120 ticks within frame budget with zero NaNs', () => {
    const rng = new SeededRng(999);
    const engine = new SimulationEngine({
      seed: 999,
      maxAgents: 420,
      maxFood: 600,
      initialHerbivores: 280,
      initialCarnivores: 40,
      initialFood: 300,
    });
    expect(createRandomGenome(rng, 'herbivore').weights.length).toBe(NN_WEIGHT_COUNT);

    const start = performance.now();
    engine.step(120);
    const elapsedMs = performance.now() - start;

    const view = engine.getRenderView();
    expect(elapsedMs).toBeLessThan(2000);
    expect(view.tick).toBe(120);
    for (let i = 0; i < view.agentCount; i++) {
      expect(Number.isFinite(view.agentX[i])).toBe(true);
      expect(Number.isFinite(view.agentY[i])).toBe(true);
      expect(Number.isFinite(view.agentHeading[i])).toBe(true);
      expect(Number.isFinite(view.agentEnergy[i])).toBe(true);
    }
  });

  it('exposes speed, visionRange, and unobstructed neural focus buffers on RenderView and AgentSnapshot', () => {
    const engine = new SimulationEngine({
      seed: 44,
      arenaWidth: 400,
      arenaHeight: 300,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
    });

    const id = engine.spawnAgent({
      x: 100,
      y: 150,
      heading: 0,
      energy: 80,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: -5,
        traitOverrides: { speed: 120, visionRange: 180 },
      }),
    })!;

    engine.spawnFood(180, 150, 28);
    engine.step(1);

    const view = engine.getRenderView();
    expect(view.agentSpeed[0]).toBeCloseTo(120, 4);
    expect(view.agentVisionRange[0]).toBeCloseTo(180, 4);
    expect(view.agentCurrentSpeed[0]).toBeGreaterThanOrEqual(0);
    expect(view.agentFocusKind[0]).toBe(FOCUS_FOOD);
    expect(view.agentFocusX[0]).toBeCloseTo(180, 4);
    expect(view.agentFocusY[0]).toBeCloseTo(150, 4);

    const snap = engine.getAgentSnapshot(id)!;
    expect(snap.focusKind).toBe(FOCUS_FOOD);
    expect(snap.focusX).toBeCloseTo(180, 4);

    // Occlude food with an obstacle -> focus clears on next tick
    engine.addObstacle({ x: 140, y: 100, width: 20, height: 100 });
    engine.step(1);
    expect(engine.getRenderView().agentFocusKind[0]).toBe(FOCUS_NONE);
  });

  it('clamps and persists mutation multipliers in EnvironmentState across snapshots', () => {
    const engine = new SimulationEngine({ seed: 51 });
    engine.setEnvironment({ mutationRateMultiplier: 10, mutationStrengthMultiplier: 0.01 });

    expect(engine.getEnvironment().mutationRateMultiplier).toBe(5);
    expect(engine.getEnvironment().mutationStrengthMultiplier).toBe(0.1);

    const snap = JSON.parse(JSON.stringify(engine.exportSnapshot()));
    const restored = new SimulationEngine();
    restored.importSnapshot(snap);

    expect(restored.getEnvironment().mutationRateMultiplier).toBe(5);
    expect(restored.getEnvironment().mutationStrengthMultiplier).toBe(0.1);
  });

  it('captures tick-0 baseline telemetry, parent offspringCount, live watched brain activations, and clade live traits', () => {
    const engine = new SimulationEngine({
      seed: 64,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
      reproductionMode: 'asexual',
      reproductionEnergyRatio: 0.6,
    });

    const baseline = engine.getBaselineTelemetry();
    expect(baseline).not.toBeNull();
    expect(baseline!.tick).toBe(0);

    const parentId = engine.spawnAgent({
      x: 300,
      y: 300,
      heading: 0,
      energy: 110,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: -5,
        reproduceBias: 5,
        traitOverrides: { speed: 95, size: 10, visionRange: 180 },
      }),
    })!;
    engine.spawnFood(360, 300, 25);

    engine.setWatchedAgent(parentId);
    const initialBrain = engine.getWatchedBrainActivations();
    expect(initialBrain).not.toBeNull();
    expect(initialBrain!.inputs).toHaveLength(NN_INPUT_COUNT);
    expect(initialBrain!.hidden).toHaveLength(NN_HIDDEN_COUNT);
    expect(initialBrain!.outputs).toHaveLength(NN_OUTPUT_COUNT);
    expect(initialBrain!.inputs[1]).toBeGreaterThan(0); // food proximity detected immediately

    engine.step(1);
    const parentSnap = engine.getAgentSnapshot(parentId)!;
    expect(parentSnap.offspringCount).toBe(1);

    const liveBrain = engine.getWatchedBrainActivations()!;
    expect(liveBrain.outputs[1]).toBeGreaterThanOrEqual(0);
    expect(liveBrain.outputs[1]).toBeLessThanOrEqual(1);

    const liveTraits = engine.getCladeLiveTraits(parentSnap.cladeId);
    expect(liveTraits).not.toBeNull();
    expect(liveTraits!.speed).toBeGreaterThan(0);

    engine.setWatchedAgent(null);
    expect(engine.getWatchedBrainActivations()).toBeNull();
  });

  it('applies spatial temperatureGradient and foodGradient across arena halves and persists in snapshots', () => {
    const engine = new SimulationEngine({
      seed: 71,
      arenaWidth: 800,
      arenaHeight: 400,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 60,
      foodPatchiness: 0,
    });

    engine.setEnvironment({
      temperature: 0.5,
      temperatureGradient: -0.9, // clamped to -0.5 (left hot ~1.0, right cold ~0.0)
      foodGradient: 2.0, // clamped to 1.0 (heavily biased right)
    });
    expect(engine.getEnvironment().temperatureGradient).toBe(-0.5);
    expect(engine.getEnvironment().foodGradient).toBe(1);

    // Large organisms: left hot side imposes high Bergmann thermal drain, right cold side optimal
    const leftId = engine.spawnAgent({
      x: 80,
      y: 200,
      energy: 150,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: -5,
        traitOverrides: { size: 19, speed: 60, visionRange: 80 },
      }),
    })!;
    const rightId = engine.spawnAgent({
      x: 720,
      y: 200,
      energy: 150,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: -5,
        traitOverrides: { size: 19, speed: 60, visionRange: 80 },
      }),
    })!;

    engine.step(60);
    expect(engine.getAgentSnapshot(leftId)!.energy).toBeLessThan(
      engine.getAgentSnapshot(rightId)!.energy,
    );

    const view = engine.getRenderView();
    let leftFood = 0;
    let rightFood = 0;
    for (let i = 0; i < view.foodCount; i++) {
      if (view.foodX[i] >= 400) rightFood++;
      else leftFood++;
    }
    expect(rightFood).toBeGreaterThan(leftFood);

    const snap = JSON.parse(JSON.stringify(engine.exportSnapshot()));
    const restored = new SimulationEngine();
    restored.importSnapshot(snap);
    expect(restored.getEnvironment().temperatureGradient).toBe(-0.5);
    expect(restored.getEnvironment().foodGradient).toBe(1);
  });

  it('sustains 500+ agents cleanly under stress with zero NaNs', () => {
    const engine = new SimulationEngine({
      seed: 510,
      maxAgents: 540,
      maxFood: 600,
      initialHerbivores: 440,
      initialCarnivores: 70,
      initialFood: 350,
    });

    const start = performance.now();
    engine.step(60);
    const elapsedMs = performance.now() - start;

    const view = engine.getRenderView();
    expect(elapsedMs).toBeLessThan(2000);
    expect(view.agentCount).toBeGreaterThan(450);
    for (let i = 0; i < view.agentCount; i++) {
      expect(Number.isFinite(view.agentX[i])).toBe(true);
      expect(Number.isFinite(view.agentEnergy[i])).toBe(true);
    }
  });

  it('seeds initial populations under 1 ancestral root clade per diet', () => {
    const engine = new SimulationEngine({
      seed: 77,
      initialHerbivores: 30,
      initialCarnivores: 6,
      initialFood: 120,
    });

    const clades = engine.getPhylogeny();
    expect(clades).toHaveLength(2);
    const herbRoot = clades.find((c) => c.diet === 'herbivore')!;
    const carnRoot = clades.find((c) => c.diet === 'carnivore')!;
    expect(herbRoot.parentId).toBeNull();
    expect(herbRoot.currentPopulation).toBe(30);
    expect(herbRoot.peakPopulation).toBe(30);
    expect(carnRoot.parentId).toBeNull();
    expect(carnRoot.currentPopulation).toBe(6);
    expect(carnRoot.peakPopulation).toBe(6);
  });

  it('enforces forward FOV blind spots and detects forward walls in neural input 9', () => {
    const engine = new SimulationEngine({
      seed: 88,
      arenaWidth: 400,
      arenaHeight: 300,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
    });

    // Carnivore facing +X (heading 0) with prey directly behind (-X, outside 120° FOV and outside close-sense)
    const hunterId = engine.spawnAgent({
      x: 200,
      y: 150,
      heading: 0,
      energy: 90,
      genome: makeSteeredGenome('carnivore', {
        thrustBias: -5,
        traitOverrides: { visionRange: 180, size: 10 },
      }),
    })!;
    engine.spawnAgent({
      x: 130,
      y: 150,
      heading: 0,
      energy: 60,
      genome: makeSteeredGenome('herbivore', { thrustBias: -5 }),
    });

    engine.setWatchedAgent(hunterId);
    const blindBrain = engine.getWatchedBrainActivations()!;
    expect(blindBrain.inputs[5]).toBe(0); // prey behind is outside FOV

    // Prey ahead (+X) is inside FOV and focused
    engine.spawnAgent({
      x: 270,
      y: 150,
      heading: 0,
      energy: 60,
      genome: makeSteeredGenome('herbivore', { thrustBias: -5 }),
    });
    engine.setWatchedAgent(hunterId);
    const seenBrain = engine.getWatchedBrainActivations()!;
    expect(seenBrain.inputs[5]).toBeGreaterThan(0);
    expect(engine.getAgentSnapshot(hunterId)!.focusKind).toBe(FOCUS_PREY);

    // Wall proximity test: facing close to right wall (x=370 of 400)
    const wallWatcherId = engine.spawnAgent({
      x: 370,
      y: 150,
      heading: 0,
      energy: 80,
      genome: makeSteeredGenome('herbivore', { thrustBias: -5, traitOverrides: { visionRange: 120 } }),
    })!;
    engine.setWatchedAgent(wallWatcherId);
    const wallBrain = engine.getWatchedBrainActivations()!;
    expect(wallBrain.inputs[9]).toBeGreaterThan(0.6);
  });

  it('supports senescence drag, carrion drops on natural death, scavenging, and decay', () => {
    const engine = new SimulationEngine({
      seed: 91,
      arenaWidth: 400,
      arenaHeight: 300,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
      senescenceEnabled: true,
      senescenceAgeTicks: 10,
      carrionEnabled: true,
      carrionDecayPerSecond: 10,
      carrionEnergyRatio: 0.4,
    });

    const victimId = engine.spawnAgent({
      x: 200,
      y: 150,
      energy: 2,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: -5,
        traitOverrides: { size: 10, speed: 120, energyEfficiency: 0.2 },
      }),
    })!;

    // Step until victim dies naturally -> carrion spawned
    engine.step(90);
    expect(engine.getAgentSnapshot(victimId)).toBeNull();
    const afterDeath = engine.getRenderView();
    expect(afterDeath.carrionCount).toBe(1);

    // Spawn a carnivore near the carrion to verify FOCUS_CARRION and scavenging
    const scavengerId = engine.spawnAgent({
      x: afterDeath.carrionX[0] - 25,
      y: afterDeath.carrionY[0],
      heading: 0,
      energy: 25,
      genome: makeSteeredGenome('carnivore', {
        thrustBias: -5,
        traitOverrides: { visionRange: 150, size: 10 },
      }),
    })!;
    engine.setWatchedAgent(scavengerId);
    expect(engine.getAgentSnapshot(scavengerId)!.focusKind).toBe(FOCUS_CARRION);

    // Spawn carrion right under scavenger so it feeds
    engine.spawnCarrion(afterDeath.carrionX[0] - 25, afterDeath.carrionY[0], 30);
    engine.step(1);
    expect(engine.getAgentSnapshot(scavengerId)!.energy).toBeGreaterThan(50);

    // Run long enough for leftover carrion to decay completely
    engine.step(600);
    expect(engine.getRenderView().carrionCount).toBe(0);
  });

  it('sustains active carnivores in a realistic sandbox run across hundreds of ticks', () => {
    const engine = new SimulationEngine({
      seed: 42,
      initialHerbivores: 45,
      initialCarnivores: 8,
      initialFood: 180,
      carrionEnabled: true,
      senescenceEnabled: true,
    });

    engine.step(600);
    const view = engine.getRenderView();
    let carnivores = 0;
    for (let i = 0; i < view.agentCount; i++) {
      if (view.agentDiet[i] === 1) carnivores++;
    }
    expect(carnivores).toBeGreaterThan(0);
  });

  it('validates snapshots and applies runtime config patches cleanly', () => {
    const engine = new SimulationEngine({ seed: 123 });
    const snap = JSON.parse(JSON.stringify(engine.exportSnapshot()));
    expect(validateSimulationSnapshot(snap).ok).toBe(true);
    expect(validateSimulationSnapshot({ version: 1 }).ok).toBe(false);
    expect(validateSimulationSnapshot('bad').ok).toBe(false);

    engine.updateRuntimeConfig({
      reproductionMode: 'sexual',
      dietMutationChance: 0.05,
      allowCarnivoreCannibalism: true,
      speciationThreshold: 0.2,
    });
    const cfg = engine.getConfig();
    expect(cfg.reproductionMode).toBe('sexual');
    expect(cfg.dietMutationChance).toBe(0.05);
    expect(cfg.allowCarnivoreCannibalism).toBe(true);
    expect(cfg.speciationThreshold).toBe(0.2);

    // Hardened snapshot validation rejects invalid fields that could crash or inject NaN
    const badCellSize = structuredClone(snap);
    badCellSize.config.cellSize = 0;
    expect(validateSimulationSnapshot(badCellSize).ok).toBe(false);

    const badFood = structuredClone(snap);
    badFood.foods.push(null);
    expect(validateSimulationSnapshot(badFood).ok).toBe(false);

    const badAgentEnergy = structuredClone(snap);
    badAgentEnergy.agents[0].maxEnergy = 0;
    expect(validateSimulationSnapshot(badAgentEnergy).ok).toBe(false);

    const badWeights = structuredClone(snap);
    badWeights.agents[0].weights[0] = null;
    expect(validateSimulationSnapshot(badWeights).ok).toBe(false);
  });

  it('drops carrion on high-drain senescent natural deaths and compacts fully eaten carrion on the same tick', () => {
    const engine = new SimulationEngine({
      seed: 131,
      arenaWidth: 400,
      arenaHeight: 300,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
      senescenceEnabled: true,
      senescenceAgeTicks: 10,
      carrionEnabled: true,
      carrionDecayPerSecond: 0.1,
      carrionEnergyRatio: 0.4,
    });

    // Large, fast, hot-stressed organism drains > 1.5 energy in a single tick without predation
    engine.setEnvironment({ temperature: 0.99 });
    engine.spawnAgent({
      x: 100,
      y: 150,
      energy: 1.2,
      genome: makeSteeredGenome('herbivore', {
        thrustBias: 5,
        traitOverrides: { speed: 220, size: 20, visionRange: 250, energyEfficiency: 0.05 },
      }),
    });

    engine.step(2);
    const afterSenescentDeath = engine.getRenderView();
    expect(afterSenescentDeath.agentCount).toBe(0);
    expect(afterSenescentDeath.carrionCount).toBe(1);

    // Carnivore eats a small carrion completely -> carrion is compacted on that same tick
    const eng2 = new SimulationEngine({
      seed: 132,
      arenaWidth: 400,
      arenaHeight: 300,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
      carrionEnabled: true,
      carrionDecayPerSecond: 0.1,
    });
    eng2.spawnAgent({
      x: 200,
      y: 150,
      energy: 20,
      genome: makeSteeredGenome('carnivore', { thrustBias: -5 }),
    });
    eng2.spawnCarrion(200, 150, 10);
    eng2.step(1);
    expect(eng2.getRenderView().carrionCount).toBe(0);
  });
});
