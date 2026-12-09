import { clamp, type Obstacle, type RenderView } from '../engine/index.ts';

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4.0;

export interface CameraState {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export function fitArenaToViewport(
  arenaWidth: number,
  arenaHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  padding = 36,
): CameraState {
  const safeW = Math.max(120, viewportWidth - padding * 2);
  const safeH = Math.max(120, viewportHeight - padding * 2);
  const zoom = clamp(Math.min(safeW / arenaWidth, safeH / arenaHeight), MIN_ZOOM, MAX_ZOOM);
  return {
    x: arenaWidth * 0.5,
    y: arenaHeight * 0.5,
    zoom,
  };
}

export function screenToWorld(
  cam: CameraState,
  screenX: number,
  screenY: number,
  viewportWidth: number,
  viewportHeight: number,
  out: Point2D,
): Point2D {
  out.x = cam.x + (screenX - viewportWidth * 0.5) / cam.zoom;
  out.y = cam.y + (screenY - viewportHeight * 0.5) / cam.zoom;
  return out;
}

export function worldToScreen(
  cam: CameraState,
  worldX: number,
  worldY: number,
  viewportWidth: number,
  viewportHeight: number,
  out: Point2D,
): Point2D {
  out.x = (worldX - cam.x) * cam.zoom + viewportWidth * 0.5;
  out.y = (worldY - cam.y) * cam.zoom + viewportHeight * 0.5;
  return out;
}

export function zoomAtScreenPoint(
  cam: CameraState,
  factor: number,
  screenX: number,
  screenY: number,
  viewportWidth: number,
  viewportHeight: number,
): CameraState {
  const nextZoom = clamp(cam.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  if (nextZoom === cam.zoom) return cam;

  const worldBeforeX = cam.x + (screenX - viewportWidth * 0.5) / cam.zoom;
  const worldBeforeY = cam.y + (screenY - viewportHeight * 0.5) / cam.zoom;
  return {
    x: worldBeforeX - (screenX - viewportWidth * 0.5) / nextZoom,
    y: worldBeforeY - (screenY - viewportHeight * 0.5) / nextZoom,
    zoom: nextZoom,
  };
}

export function panByScreenDelta(cam: CameraState, dx: number, dy: number): CameraState {
  return {
    x: cam.x - dx / cam.zoom,
    y: cam.y - dy / cam.zoom,
    zoom: cam.zoom,
  };
}

export function hitTestAgent(
  view: RenderView,
  worldX: number,
  worldY: number,
  extraRadiusWorld: number,
): number | null {
  let bestId: number | null = null;
  let bestDistSq = Infinity;

  for (let i = 0; i < view.agentCount; i++) {
    const r = view.agentSize[i] + extraRadiusWorld;
    const dx = view.agentX[i] - worldX;
    const dy = view.agentY[i] - worldY;
    const dSq = dx * dx + dy * dy;
    if (dSq <= r * r && dSq < bestDistSq) {
      bestDistSq = dSq;
      bestId = view.agentId[i];
    }
  }
  return bestId;
}

export function hitTestObstacle(
  obstacles: readonly Obstacle[],
  worldX: number,
  worldY: number,
): Obstacle | null {
  for (let i = obstacles.length - 1; i >= 0; i--) {
    const o = obstacles[i];
    if (
      worldX >= o.x &&
      worldX <= o.x + o.width &&
      worldY >= o.y &&
      worldY <= o.y + o.height
    ) {
      return o;
    }
  }
  return null;
}
