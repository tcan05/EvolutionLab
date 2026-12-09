import { describe, expect, it } from 'vitest';
import {
  clampToArena,
  hasLineOfSight,
  normalizeAngleDelta,
  pointInsideObstacle,
  resolveObstacleCollision,
  segmentIntersectsAabb,
} from '../geometry.ts';
import type { Obstacle } from '../types.ts';

describe('geometry', () => {
  it('clamps circle positions to arena boundaries respecting radius', () => {
    const pos = { x: -12, y: 1050 };
    clampToArena(pos, 10, 1600, 1000);
    expect(pos.x).toBe(10);
    expect(pos.y).toBe(990);
  });

  it('pushes overlapping circles out of obstacles from edges, corners, and interior', () => {
    const obstacle: Obstacle = { id: 1, x: 100, y: 100, width: 80, height: 60 };

    // Non-overlapping
    const clear = { x: 50, y: 130 };
    expect(resolveObstacleCollision(clear, 10, obstacle)).toBe(false);
    expect(clear).toEqual({ x: 50, y: 130 });

    // Left edge overlap
    const left = { x: 94, y: 130 };
    expect(resolveObstacleCollision(left, 10, obstacle)).toBe(true);
    expect(left.x).toBeCloseTo(90, 6);
    expect(left.y).toBeCloseTo(130, 6);

    // Corner overlap
    const corner = { x: 185, y: 165 };
    expect(resolveObstacleCollision(corner, 10, obstacle)).toBe(true);
    const distFromCorner = Math.hypot(corner.x - 180, corner.y - 160);
    expect(distFromCorner).toBeCloseTo(10, 5);

    // Deep interior center
    const inside = { x: 112, y: 130 };
    expect(resolveObstacleCollision(inside, 10, obstacle)).toBe(true);
    expect(inside.x).toBeLessThanOrEqual(90);
  });

  it('detects points inside an obstacle expanded by margin', () => {
    const obstacle: Obstacle = { id: 1, x: 100, y: 100, width: 50, height: 50 };
    expect(pointInsideObstacle(125, 125, obstacle, 0)).toBe(true);
    expect(pointInsideObstacle(97, 125, obstacle, 5)).toBe(true);
    expect(pointInsideObstacle(90, 125, obstacle, 5)).toBe(false);
  });

  it('blocks line-of-sight only when an obstacle intersects the segment', () => {
    const wall: Obstacle = { id: 1, x: 100, y: 0, width: 20, height: 200 };

    expect(segmentIntersectsAabb(50, 100, 150, 100, wall)).toBe(true);
    expect(segmentIntersectsAabb(50, 100, 90, 100, wall)).toBe(false);
    expect(segmentIntersectsAabb(50, 250, 150, 250, wall)).toBe(false);

    expect(hasLineOfSight(50, 100, 150, 100, [wall])).toBe(false);
    expect(hasLineOfSight(50, 100, 90, 100, [wall])).toBe(true);
  });

  it('normalizes angle differences into [-PI, PI]', () => {
    expect(normalizeAngleDelta(Math.PI * 1.5)).toBeCloseTo(-Math.PI * 0.5, 6);
    expect(normalizeAngleDelta(-Math.PI * 1.5)).toBeCloseTo(Math.PI * 0.5, 6);
    expect(normalizeAngleDelta(0.25)).toBeCloseTo(0.25, 6);
  });
});
