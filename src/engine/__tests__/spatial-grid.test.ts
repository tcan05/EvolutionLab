import { describe, expect, it } from 'vitest';
import { SpatialHashGrid } from '../spatial-grid.ts';

describe('SpatialHashGrid', () => {
  it('finds all items within query radius across cell boundaries', () => {
    const grid = new SpatialHashGrid(400, 400, 50, 16);
    const xs = new Float32Array([48, 52, 110, 390]);
    const ys = new Float32Array([49, 51, 110, 390]);

    for (let i = 0; i < 4; i++) {
      grid.insert(i, xs[i], ys[i]);
    }

    const out = new Int32Array(16);
    const count = grid.queryRadiusInto(50, 50, 10, xs, ys, out);
    const found = Array.from(out.subarray(0, count)).sort((a, b) => a - b);

    expect(found).toEqual([0, 1]);
  });

  it('clears previous items cleanly without stale references', () => {
    const grid = new SpatialHashGrid(200, 200, 50, 8);
    const xs = new Float32Array([25, 175]);
    const ys = new Float32Array([25, 175]);

    grid.insert(0, xs[0], ys[0]);
    grid.clear();
    grid.insert(1, xs[1], ys[1]);

    const out = new Int32Array(8);
    expect(grid.queryRadiusInto(25, 25, 40, xs, ys, out)).toBe(0);
    expect(grid.queryRadiusInto(175, 175, 40, xs, ys, out)).toBe(1);
    expect(out[0]).toBe(1);
  });

  it('clamps out-of-bounds coordinates safely and respects output buffer capacity', () => {
    const grid = new SpatialHashGrid(200, 200, 50, 8);
    const xs = new Float32Array([-10, 220, 5, 6]);
    const ys = new Float32Array([-10, 220, 5, 6]);

    for (let i = 0; i < 4; i++) {
      grid.insert(i, xs[i], ys[i]);
    }

    const smallOut = new Int32Array(2);
    const count = grid.queryRadiusInto(0, 0, 30, xs, ys, smallOut);
    expect(count).toBe(2);
  });
});
