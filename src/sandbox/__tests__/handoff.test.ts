import { describe, expect, it, vi } from 'vitest';
import { SimulationEngine } from '../../engine/index.ts';
import {
  clearPendingSandboxSnapshot,
  consumePendingSandboxSnapshot,
  peekPendingSandboxSnapshot,
  setPendingSandboxSnapshot,
} from '../sandbox-handoff.ts';

describe('sandbox handoff', () => {
  it('survives React StrictMode synchronous mount-cleanup-remount cycle', () => {
    vi.useFakeTimers();
    const engine = new SimulationEngine({ seed: 404 });
    engine.setEnvironment({ mutationRateMultiplier: 3.5 });
    for (let i = 0; i < 20; i++) engine.step();
    const snap = engine.exportSnapshot();

    setPendingSandboxSnapshot(snap);

    // Mount 1 schedules clear timer
    const firstPeek = peekPendingSandboxSnapshot();
    expect(firstPeek?.tick).toBe(20);
    const timer1 = setTimeout(() => {
      if (firstPeek) clearPendingSandboxSnapshot(firstPeek);
    }, 0);

    // StrictMode cleanup 1 cancels timer 1 immediately
    clearTimeout(timer1);

    // Mount 2 must still see the exact same pending snapshot
    const secondPeek = peekPendingSandboxSnapshot();
    expect(secondPeek).toBe(snap);
    expect(secondPeek?.config.seed).toBe(404);
    expect(secondPeek?.environment.mutationRateMultiplier).toBeCloseTo(3.5, 6);

    const timer2 = setTimeout(() => {
      if (secondPeek) clearPendingSandboxSnapshot(secondPeek);
    }, 0);

    // Timer 2 fires after mount settles and clears the slot
    vi.runAllTimers();
    expect(peekPendingSandboxSnapshot()).toBeNull();
    clearTimeout(timer2);
    vi.useRealTimers();
  });

  it('does not clear a newer pending snapshot when clearing an older reference', () => {
    const engineA = new SimulationEngine({ seed: 111 });
    const engineB = new SimulationEngine({ seed: 222 });
    const snapA = engineA.exportSnapshot();
    const snapB = engineB.exportSnapshot();

    setPendingSandboxSnapshot(snapA);
    setPendingSandboxSnapshot(snapB);
    clearPendingSandboxSnapshot(snapA);

    expect(peekPendingSandboxSnapshot()).toBe(snapB);
    expect(consumePendingSandboxSnapshot()).toBe(snapB);
    expect(peekPendingSandboxSnapshot()).toBeNull();
  });
});
