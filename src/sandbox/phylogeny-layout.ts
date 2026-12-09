import type { CladeNode } from '../engine/index.ts';

export interface PositionedCladeNode {
  readonly clade: CladeNode;
  readonly startX: number;
  readonly endX: number;
  readonly y: number;
}

export interface CladeEdge {
  readonly parentId: number;
  readonly childId: number;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export type PhylogenyFilterMode = 'alive-ancestors' | 'major' | 'all';

export interface PhylogenyLayout {
  readonly nodes: readonly PositionedCladeNode[];
  readonly edges: readonly CladeEdge[];
  readonly maxTick: number;
  readonly width: number;
  readonly height: number;
}

const PAD_X = 28;
const PAD_Y = 24;
const ROW_STEP = 22;
const BASE_WIDTH = 680;
const MIN_BRANCH_SPAN = 14;

export const PHYLOGENY_PAD_X = PAD_X;
export const PHYLOGENY_PLOT_WIDTH = BASE_WIDTH - PAD_X * 2;

/**
 * Filters phylogeny clades by visibility mode while preserving unbroken parent chains to roots.
 */
export function filterPhylogenyClades(
  clades: readonly CladeNode[],
  mode: PhylogenyFilterMode,
  pinnedCladeId: number | null = null,
): CladeNode[] {
  if (mode === 'all' || clades.length === 0) {
    return [...clades].sort((a, b) => a.id - b.id);
  }

  const byId = new Map<number, CladeNode>();
  for (let i = 0; i < clades.length; i++) {
    byId.set(clades[i].id, clades[i]);
  }

  const keep = new Set<number>();
  for (let i = 0; i < clades.length; i++) {
    const clade = clades[i];
    const matches =
      mode === 'alive-ancestors'
        ? clade.currentPopulation > 0 || clade.id === pinnedCladeId
        : clade.currentPopulation > 0 ||
          clade.peakPopulation >= 3 ||
          clade.parentId === null ||
          clade.id === pinnedCladeId;
    if (!matches) continue;

    let cursor: CladeNode | undefined = clade;
    while (cursor && !keep.has(cursor.id)) {
      keep.add(cursor.id);
      cursor = cursor.parentId !== null ? byId.get(cursor.parentId) : undefined;
    }
  }

  const filtered: CladeNode[] = [];
  for (let i = 0; i < clades.length; i++) {
    if (keep.has(clades[i].id)) {
      filtered.push(clades[i]);
    }
  }
  filtered.sort((a, b) => a.id - b.id);
  return filtered;
}

/**
 * Computes a non-crossing deterministic chronogram layout for clade lineages.
 */
export function computePhylogenyLayout(
  clades: readonly CladeNode[],
  currentTick: number,
): PhylogenyLayout {
  if (clades.length === 0) {
    return {
      nodes: [],
      edges: [],
      maxTick: Math.max(1, currentTick),
      width: BASE_WIDTH,
      height: 180,
    };
  }

  const byId = new Map<number, CladeNode>();
  const children = new Map<number, CladeNode[]>();
  const roots: CladeNode[] = [];

  for (const clade of clades) {
    byId.set(clade.id, clade);
    children.set(clade.id, []);
  }

  let maxTick = Math.max(1, currentTick);
  for (const clade of clades) {
    if (clade.birthTick > maxTick) maxTick = clade.birthTick;
    if (clade.extinctionTick !== null && clade.extinctionTick > maxTick) {
      maxTick = clade.extinctionTick;
    }
    if (clade.parentId !== null && byId.has(clade.parentId)) {
      children.get(clade.parentId)!.push(clade);
    } else {
      roots.push(clade);
    }
  }

  roots.sort((a, b) => a.id - b.id);
  for (const list of children.values()) {
    list.sort((a, b) => a.id - b.id);
  }

  const ordered: CladeNode[] = [];
  const visit = (node: CladeNode): void => {
    ordered.push(node);
    const kids = children.get(node.id);
    if (!kids) return;
    for (let i = 0; i < kids.length; i++) {
      visit(kids[i]);
    }
  };
  for (let i = 0; i < roots.length; i++) {
    visit(roots[i]);
  }

  const usableWidth = BASE_WIDTH - PAD_X * 2;
  const toX = (tick: number): number => PAD_X + (tick / maxTick) * usableWidth;

  const positionedById = new Map<number, PositionedCladeNode>();
  const nodes: PositionedCladeNode[] = [];

  for (let row = 0; row < ordered.length; row++) {
    const clade = ordered[row];
    const startX = toX(clade.birthTick);
    const endTick = clade.extinctionTick ?? maxTick;
    const rawEndX = toX(endTick);
    const endX = Math.max(startX + MIN_BRANCH_SPAN, rawEndX);
    const y = PAD_Y + row * ROW_STEP;
    const positioned: PositionedCladeNode = { clade, startX, endX, y };
    nodes.push(positioned);
    positionedById.set(clade.id, positioned);
  }

  const edges: CladeEdge[] = [];
  for (const node of nodes) {
    if (node.clade.parentId === null) continue;
    const parent = positionedById.get(node.clade.parentId);
    if (!parent) continue;
    edges.push({
      parentId: parent.clade.id,
      childId: node.clade.id,
      x1: node.startX,
      y1: parent.y,
      x2: node.startX,
      y2: node.y,
    });
  }

  const height = Math.max(180, PAD_Y * 2 + Math.max(0, nodes.length - 1) * ROW_STEP);
  const maxEndX = nodes.reduce((acc, n) => Math.max(acc, n.endX), BASE_WIDTH - PAD_X);
  return {
    nodes,
    edges,
    maxTick,
    width: Math.max(BASE_WIDTH, maxEndX + PAD_X),
    height,
  };
}
