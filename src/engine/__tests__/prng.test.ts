import { describe, expect, it } from 'vitest';
import { SeededRng } from '../prng.ts';

describe('SeededRng', () => {
  it('produces identical deterministic sequences for the same seed', () => {
    const a = new SeededRng(42);
    const b = new SeededRng(42);

    const seqA = Array.from({ length: 20 }, () => a.next());
    const seqB = Array.from({ length: 20 }, () => b.next());

    expect(seqA).toEqual(seqB);
  });

  it('produces distinct sequences for different seeds', () => {
    const a = new SeededRng(42);
    const b = new SeededRng(43);

    const seqA = Array.from({ length: 10 }, () => a.next());
    const seqB = Array.from({ length: 10 }, () => b.next());

    expect(seqA).not.toEqual(seqB);
  });

  it('generates floats in [0, 1), ranges in [min, max), and ints in [min, max)', () => {
    const rng = new SeededRng(12345);

    for (let i = 0; i < 500; i++) {
      const u = rng.next();
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);

      const r = rng.nextRange(-5, 12);
      expect(r).toBeGreaterThanOrEqual(-5);
      expect(r).toBeLessThan(12);

      const n = rng.nextInt(3, 9);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThan(9);
    }
  });

  it('restores exact future sequence including mid-Box-Muller Gaussian state', () => {
    const rng = new SeededRng(999);
    rng.next();
    rng.nextGaussian(); // consumes one of the two Box-Muller values, leaving spare populated
    const snapshot = rng.getState();

    const expected = [rng.nextGaussian(), rng.next(), rng.nextGaussian(), rng.nextInt(0, 100)];

    const restored = new SeededRng(1);
    restored.setState(snapshot);
    const actual = [
      restored.nextGaussian(),
      restored.next(),
      restored.nextGaussian(),
      restored.nextInt(0, 100),
    ];

    expect(actual).toEqual(expected);
  });
});
