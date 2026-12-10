import type { Obstacle } from './types.ts';

export interface MutablePoint {
  x: number;
  y: number;
}

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function normalizeAngleDelta(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function clampToArena(
  pos: MutablePoint,
  radius: number,
  arenaWidth: number,
  arenaHeight: number,
): void {
  pos.x = clamp(pos.x, radius, Math.max(radius, arenaWidth - radius));
  pos.y = clamp(pos.y, radius, Math.max(radius, arenaHeight - radius));
}

export function constrainPointToArena(
  pos: MutablePoint,
  radius: number,
  obstacles: readonly Obstacle[],
  arenaWidth: number,
  arenaHeight: number,
): void {
  for (let i = 0; i < obstacles.length; i++) {
    resolveObstacleCollision(pos, radius, obstacles[i]);
  }
  clampToArena(pos, radius, arenaWidth, arenaHeight);
}

export function pointInsideObstacle(
  x: number,
  y: number,
  obstacle: Obstacle,
  margin = 0,
): boolean {
  return (
    x >= obstacle.x - margin &&
    x <= obstacle.x + obstacle.width + margin &&
    y >= obstacle.y - margin &&
    y <= obstacle.y + obstacle.height + margin
  );
}

export function resolveObstacleCollision(
  pos: MutablePoint,
  radius: number,
  obstacle: Obstacle,
): boolean {
  const minX = obstacle.x;
  const maxX = obstacle.x + obstacle.width;
  const minY = obstacle.y;
  const maxY = obstacle.y + obstacle.height;

  const closestX = clamp(pos.x, minX, maxX);
  const closestY = clamp(pos.y, minY, maxY);
  const dx = pos.x - closestX;
  const dy = pos.y - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq > 0) {
    if (distSq >= radius * radius) {
      return false;
    }
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    pos.x += (dx / dist) * push;
    pos.y += (dy / dist) * push;
    return true;
  }

  // Center is inside the AABB: push out across nearest edge.
  const penLeft = pos.x - minX;
  const penRight = maxX - pos.x;
  const penTop = pos.y - minY;
  const penBottom = maxY - pos.y;
  const minPen = Math.min(penLeft, penRight, penTop, penBottom);

  if (minPen === penLeft) pos.x = minX - radius;
  else if (minPen === penRight) pos.x = maxX + radius;
  else if (minPen === penTop) pos.y = minY - radius;
  else pos.y = maxY + radius;

  return true;
}

export function segmentIntersectsAabb(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  obstacle: Obstacle,
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const minX = obstacle.x;
  const maxX = obstacle.x + obstacle.width;
  const minY = obstacle.y;
  const maxY = obstacle.y + obstacle.height;

  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-9) {
    if (x1 < minX || x1 > maxX) return false;
  } else {
    const invDx = 1 / dx;
    let t1 = (minX - x1) * invDx;
    let t2 = (maxX - x1) * invDx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dy) < 1e-9) {
    if (y1 < minY || y1 > maxY) return false;
  } else {
    const invDy = 1 / dy;
    let t1 = (minY - y1) * invDy;
    let t2 = (maxY - y1) * invDy;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return true;
}

export function hasLineOfSight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  obstacles: readonly Obstacle[],
): boolean {
  for (let i = 0; i < obstacles.length; i++) {
    if (segmentIntersectsAabb(x1, y1, x2, y2, obstacles[i])) {
      return false;
    }
  }
  return true;
}

/**
 * Casts a single forward ray of length `maxDist` against arena walls and obstacles.
 * Returns normalized proximity in [0, 1], where 0 means clear beyond `maxDist` and 1 means contact.
 */
export function computeForwardWallProximity(
  x: number,
  y: number,
  heading: number,
  maxDist: number,
  obstacles: readonly Obstacle[],
  arenaWidth: number,
  arenaHeight: number,
): number {
  if (maxDist <= 0) return 0;
  const dx = Math.cos(heading);
  const dy = Math.sin(heading);
  let minDist = maxDist;

  if (dx > 1e-6) {
    const t = (arenaWidth - x) / dx;
    if (t >= 0 && t < minDist) minDist = t;
  } else if (dx < -1e-6) {
    const t = -x / dx;
    if (t >= 0 && t < minDist) minDist = t;
  }

  if (dy > 1e-6) {
    const t = (arenaHeight - y) / dy;
    if (t >= 0 && t < minDist) minDist = t;
  } else if (dy < -1e-6) {
    const t = -y / dy;
    if (t >= 0 && t < minDist) minDist = t;
  }

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    const minX = o.x;
    const maxX = o.x + o.width;
    const minY = o.y;
    const maxY = o.y + o.height;

    let tMin = 0;
    let tMax = minDist;

    if (Math.abs(dx) < 1e-9) {
      if (x < minX || x > maxX) continue;
    } else {
      const invDx = 1 / dx;
      let t1 = (minX - x) * invDx;
      let t2 = (maxX - x) * invDx;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (Math.abs(dy) < 1e-9) {
      if (y < minY || y > maxY) continue;
    } else {
      const invDy = 1 / dy;
      let t1 = (minY - y) * invDy;
      let t2 = (maxY - y) * invDy;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (tMin >= 0 && tMin < minDist) {
      minDist = tMin;
    }
  }

  return clamp(1 - minDist / maxDist, 0, 1);
}
