import { describe, expect, it } from 'vitest';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  fitArenaToViewport,
  hitTestAgent,
  hitTestObstacle,
  panByScreenDelta,
  screenToWorld,
  worldToScreen,
  zoomAtScreenPoint,
} from '../camera.ts';
import { SimulationEngine } from '../../engine/index.ts';

describe('sandbox camera', () => {
  it('fits the arena centered in the viewport with padding', () => {
    const cam = fitArenaToViewport(1600, 1000, 1200, 800, 40);
    expect(cam.x).toBe(800);
    expect(cam.y).toBe(500);
    // 1120 / 1600 = 0.7, 720 / 1000 = 0.72 -> min = 0.7
    expect(cam.zoom).toBeCloseTo(0.7, 5);
  });

  it('round-trips screenToWorld and worldToScreen accurately', () => {
    const cam = { x: 640, y: 420, zoom: 1.4 };
    const worldPt = { x: 0, y: 0 };
    const screenPt = { x: 0, y: 0 };

    screenToWorld(cam, 310, 520, 1200, 800, worldPt);
    worldToScreen(cam, worldPt.x, worldPt.y, 1200, 800, screenPt);

    expect(screenPt.x).toBeCloseTo(310, 6);
    expect(screenPt.y).toBeCloseTo(520, 6);
  });

  it('zooms around the cursor screen point while clamping zoom bounds', () => {
    const cam = { x: 800, y: 500, zoom: 1 };
    const cursorX = 950;
    const cursorY = 300;
    const before = { x: 0, y: 0 };
    const after = { x: 0, y: 0 };

    screenToWorld(cam, cursorX, cursorY, 1200, 800, before);
    const zoomed = zoomAtScreenPoint(cam, 1.5, cursorX, cursorY, 1200, 800);
    screenToWorld(zoomed, cursorX, cursorY, 1200, 800, after);

    expect(zoomed.zoom).toBeCloseTo(1.5, 6);
    expect(after.x).toBeCloseTo(before.x, 4);
    expect(after.y).toBeCloseTo(before.y, 4);

    expect(zoomAtScreenPoint(cam, 100, cursorX, cursorY, 1200, 800).zoom).toBe(MAX_ZOOM);
    expect(zoomAtScreenPoint(cam, 0.01, cursorX, cursorY, 1200, 800).zoom).toBe(MIN_ZOOM);
  });

  it('pans camera opposite to screen drag delta divided by zoom', () => {
    const cam = { x: 500, y: 500, zoom: 2 };
    const panned = panByScreenDelta(cam, 40, -20);
    expect(panned.x).toBe(480);
    expect(panned.y).toBe(510);
  });

  it('hit-tests closest agent and obstacle in world coordinates', () => {
    const engine = new SimulationEngine({
      seed: 1,
      initialHerbivores: 0,
      initialCarnivores: 0,
      initialFood: 0,
      foodBaseRegenPerSecond: 0,
    });
    const idA = engine.spawnAgent({ x: 200, y: 200, diet: 'herbivore' })!;
    const idB = engine.spawnAgent({ x: 230, y: 200, diet: 'carnivore' })!;
    const view = engine.getRenderView();

    expect(hitTestAgent(view, 202, 200, 8)).toBe(idA);
    expect(hitTestAgent(view, 229, 200, 8)).toBe(idB);
    expect(hitTestAgent(view, 800, 800, 8)).toBeNull();

    const obs = engine.addObstacle({ x: 400, y: 300, width: 80, height: 120 });
    expect(hitTestObstacle([obs], 440, 350)?.id).toBe(obs.id);
    expect(hitTestObstacle([obs], 100, 100)).toBeNull();
  });
});
