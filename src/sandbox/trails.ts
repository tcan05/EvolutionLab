import type { RenderView } from '../engine/index.ts';

export const TRAIL_POINT_COUNT = 14;
const MIN_STEP_DIST_SQ = 2.5 * 2.5;

export interface AgentTrail {
  readonly xs: Float32Array;
  readonly ys: Float32Array;
  head: number;
  count: number;
  lastX: number;
  lastY: number;
  lastSeenPass: number;
}

/**
 * Fixed-capacity ring buffer store for per-organism movement trails.
 */
export class TrailStore {
  private readonly entries = new Map<number, AgentTrail>();
  private readonly freePool: AgentTrail[] = [];
  private pass = 0;

  clear(): void {
    for (const trail of this.entries.values()) {
      trail.count = 0;
      trail.head = 0;
      this.freePool.push(trail);
    }
    this.entries.clear();
  }

  getLength(agentId: number): number {
    return this.entries.get(agentId)?.count ?? 0;
  }

  getEntry(agentId: number): AgentTrail | undefined {
    return this.entries.get(agentId);
  }

  record(view: RenderView): void {
    this.pass++;
    for (let i = 0; i < view.agentCount; i++) {
      const id = view.agentId[i];
      const x = view.agentX[i];
      const y = view.agentY[i];
      let trail = this.entries.get(id);

      if (!trail) {
        trail = this.acquireTrail(x, y);
        this.entries.set(id, trail);
        continue;
      }

      trail.lastSeenPass = this.pass;
      const dx = x - trail.lastX;
      const dy = y - trail.lastY;
      if (dx * dx + dy * dy < MIN_STEP_DIST_SQ) continue;

      trail.xs[trail.head] = x;
      trail.ys[trail.head] = y;
      trail.head = (trail.head + 1) % TRAIL_POINT_COUNT;
      if (trail.count < TRAIL_POINT_COUNT) {
        trail.count++;
      }
      trail.lastX = x;
      trail.lastY = y;
    }

    if (this.entries.size > view.agentCount) {
      for (const [id, trail] of this.entries) {
        if (trail.lastSeenPass !== this.pass) {
          this.entries.delete(id);
          trail.count = 0;
          trail.head = 0;
          this.freePool.push(trail);
        }
      }
    }
  }

  private acquireTrail(x: number, y: number): AgentTrail {
    const recycled = this.freePool.pop();
    if (recycled) {
      recycled.xs[0] = x;
      recycled.ys[0] = y;
      recycled.head = 1;
      recycled.count = 1;
      recycled.lastX = x;
      recycled.lastY = y;
      recycled.lastSeenPass = this.pass;
      return recycled;
    }

    const xs = new Float32Array(TRAIL_POINT_COUNT);
    const ys = new Float32Array(TRAIL_POINT_COUNT);
    xs[0] = x;
    ys[0] = y;
    return {
      xs,
      ys,
      head: 1,
      count: 1,
      lastX: x,
      lastY: y,
      lastSeenPass: this.pass,
    };
  }
}
