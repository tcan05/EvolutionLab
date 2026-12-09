import { describe, expect, it } from 'vitest';
import { TrailStore, TRAIL_POINT_COUNT } from '../trails.ts';
import { SimulationEngine } from '../../engine/index.ts';

describe('TrailStore', () => {
  it('records movement points per living agent and ignores near-stationary jitter', () => {
    const engine = new SimulationEngine({
      seed: 3,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
    });
    const id = engine.spawnAgent({ x: 200, y: 200, diet: 'herbivore' })!;
    const trails = new TrailStore();

    const view = engine.getRenderView();
    trails.record(view);
    expect(trails.getLength(id)).toBe(1);

    // Move less than minimum threshold (< 2.5 units)
    view.agentX[0] = 201;
    trails.record(view);
    expect(trails.getLength(id)).toBe(1);

    // Move enough to append samples up to ring capacity
    for (let i = 1; i <= TRAIL_POINT_COUNT + 5; i++) {
      view.agentX[0] = 200 + i * 5;
      trails.record(view);
    }
    expect(trails.getLength(id)).toBe(TRAIL_POINT_COUNT);
  });

  it('prunes trails for dead or removed agents and clears cleanly', () => {
    const engine = new SimulationEngine({
      seed: 4,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
    });
    const id1 = engine.spawnAgent({ x: 100, y: 100, diet: 'herbivore' })!;
    const id2 = engine.spawnAgent({ x: 300, y: 300, diet: 'herbivore' })!;
    const trails = new TrailStore();

    trails.record(engine.getRenderView());
    expect(trails.getLength(id1)).toBe(1);
    expect(trails.getLength(id2)).toBe(1);

    // Remove id1 from view by resetting
    engine.reset({ initialHerbivores: 0, initialCarnivores: 0, initialFood: 0 });
    trails.record(engine.getRenderView());
    expect(trails.getLength(id1)).toBe(0);
    expect(trails.getLength(id2)).toBe(0);

    trails.clear();
    expect(trails.getLength(id2)).toBe(0);
  });
});
