import type { RngState } from './types.ts';

/**
 * Deterministic Mulberry32 PRNG with stateful Box-Muller Gaussian sampling.
 */
export class SeededRng {
  private state: number;
  private hasSpare = false;
  private spare = 0;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  nextRange(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  nextInt(min: number, maxExclusive: number): number {
    return Math.floor(this.nextRange(min, maxExclusive));
  }

  nextGaussian(): number {
    if (this.hasSpare) {
      this.hasSpare = false;
      return this.spare;
    }

    let u1 = this.next();
    while (u1 <= 1e-12) {
      u1 = this.next();
    }
    const u2 = this.next();
    const mag = Math.sqrt(-2.0 * Math.log(u1));
    const angle = 2.0 * Math.PI * u2;
    this.spare = mag * Math.sin(angle);
    this.hasSpare = true;
    return mag * Math.cos(angle);
  }

  getState(): RngState {
    return {
      state: this.state,
      hasSpare: this.hasSpare,
      spare: this.spare,
    };
  }

  setState(snapshot: RngState): void {
    this.state = snapshot.state >>> 0;
    this.hasSpare = snapshot.hasSpare;
    this.spare = snapshot.spare;
  }
}
