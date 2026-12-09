import type { SimulationSnapshot } from '../engine/index.ts';

let pendingSnapshot: SimulationSnapshot | null = null;

export function setPendingSandboxSnapshot(snapshot: SimulationSnapshot): void {
  pendingSnapshot = snapshot;
}

export function peekPendingSandboxSnapshot(): SimulationSnapshot | null {
  return pendingSnapshot;
}

export function clearPendingSandboxSnapshot(expected?: SimulationSnapshot): void {
  if (!expected || pendingSnapshot === expected) {
    pendingSnapshot = null;
  }
}

export function consumePendingSandboxSnapshot(): SimulationSnapshot | null {
  const snap = pendingSnapshot;
  pendingSnapshot = null;
  return snap;
}
