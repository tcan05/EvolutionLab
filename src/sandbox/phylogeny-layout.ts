import { TRAIT_BOUNDS, type CladeNode, type DietType } from '../engine/index.ts';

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

export interface TreePositionedNode {
  readonly clade: CladeNode;
  readonly x: number;
  readonly y: number;
  readonly depth: number;
  readonly childCount: number;
  readonly isCollapsed: boolean;
  readonly hiddenDescendantCount: number;
  readonly hiddenLivingCount: number;
  readonly hasLivingDescendant: boolean;
  readonly traitBadges: readonly string[];
}

export interface TreeBranchEdge {
  readonly parentId: number;
  readonly childId: number;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly isAlivePath: boolean;
  readonly childPopulation: number;
  readonly diet: DietType;
}

export interface BranchingTreeLayout {
  readonly nodes: readonly TreePositionedNode[];
  readonly edges: readonly TreeBranchEdge[];
  readonly width: number;
  readonly height: number;
  readonly maxDepth: number;
}

const PAD_X = 28;
const PAD_Y = 24;
const ROW_STEP = 22;
const BASE_WIDTH = 680;
const MIN_BRANCH_SPAN = 14;

const TREE_PAD_X = 76;
const TREE_PAD_Y = 44;
const NODE_STEP_X = 128;
const LEVEL_STEP_Y = 92;
export const TREE_NODE_HALF_H = 22;

export const PHYLOGENY_PAD_X = PAD_X;
export const PHYLOGENY_PLOT_WIDTH = BASE_WIDTH - PAD_X * 2;

const TRAIT_BADGE_SPECS: ReadonlyArray<{
  key: 'speed' | 'size' | 'visionRange' | 'energyEfficiency';
  label: string;
}> = [
  { key: 'speed', label: 'Speed' },
  { key: 'size', label: 'Size' },
  { key: 'visionRange', label: 'Vision' },
  { key: 'energyEfficiency', label: 'Eff' },
];

/**
 * Summarizes the dominant phenotypic/dietary shift at a speciation fork.
 */
export function computeTraitDivergenceBadges(
  clade: CladeNode,
  parent: CladeNode | undefined,
): string[] {
  if (!parent) return ['Ancestral'];

  const badges: string[] = [];
  if (clade.diet !== parent.diet) {
    badges.push(clade.diet === 'carnivore' ? '→ Carnivore' : '→ Herbivore');
  }

  const shifts: Array<{ label: string; absDelta: number; sign: string }> = [];
  for (const spec of TRAIT_BADGE_SPECS) {
    const bounds = TRAIT_BOUNDS[spec.key];
    const span = bounds.max - bounds.min;
    const normDelta = (clade.founderTraits[spec.key] - parent.founderTraits[spec.key]) / span;
    if (Math.abs(normDelta) >= 0.1) {
      shifts.push({
        label: spec.label,
        absDelta: Math.abs(normDelta),
        sign: normDelta > 0 ? '+' : '-',
      });
    }
  }
  shifts.sort((a, b) => b.absDelta - a.absDelta);

  const maxTraits = badges.length > 0 ? 1 : 2;
  for (let i = 0; i < Math.min(maxTraits, shifts.length); i++) {
    badges.push(`${shifts[i].sign}${shifts[i].label}`);
  }

  if (badges.length === 0 && clade.divergenceReason === 'neural') {
    badges.push('Neural Shift');
  }

  return badges;
}

/**
 * Returns the set of clade IDs from `targetId` up through its ancestors to the root.
 */
export function getAncestorChain(
  clades: readonly CladeNode[],
  targetId: number | null,
): Set<number> {
  const chain = new Set<number>();
  if (targetId === null || clades.length === 0) return chain;

  const byId = new Map<number, CladeNode>();
  for (const c of clades) byId.set(c.id, c);

  let cursor = byId.get(targetId);
  while (cursor && !chain.has(cursor.id)) {
    chain.add(cursor.id);
    cursor = cursor.parentId !== null ? byId.get(cursor.parentId) : undefined;
  }
  return chain;
}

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

function buildCladeForest(clades: readonly CladeNode[]): {
  byId: Map<number, CladeNode>;
  children: Map<number, CladeNode[]>;
  roots: CladeNode[];
} {
  const byId = new Map<number, CladeNode>();
  const children = new Map<number, CladeNode[]>();
  const roots: CladeNode[] = [];

  for (const c of clades) {
    byId.set(c.id, c);
    if (!children.has(c.id)) {
      children.set(c.id, []);
    }
  }

  for (const c of byId.values()) {
    if (c.parentId !== null && c.parentId !== c.id && byId.has(c.parentId)) {
      children.get(c.parentId)!.push(c);
    } else {
      roots.push(c);
    }
  }

  roots.sort((a, b) => a.id - b.id);
  for (const list of children.values()) {
    list.sort((a, b) => a.id - b.id);
  }

  const visited = new Set<number>();
  const markReachable = (start: CladeNode): void => {
    const stack: CladeNode[] = [start];
    while (stack.length > 0) {
      const curr = stack.pop()!;
      if (visited.has(curr.id)) continue;
      visited.add(curr.id);
      const kids = children.get(curr.id) ?? [];
      for (const kid of kids) {
        if (!visited.has(kid.id)) {
          stack.push(kid);
        }
      }
    }
  };

  for (const r of roots) {
    markReachable(r);
  }

  if (visited.size < byId.size) {
    const remaining = Array.from(byId.values())
      .filter((c) => !visited.has(c.id))
      .sort((a, b) => a.id - b.id);
    for (const candidate of remaining) {
      if (visited.has(candidate.id)) continue;
      if (candidate.parentId !== null) {
        const parentKids = children.get(candidate.parentId);
        if (parentKids) {
          const idx = parentKids.findIndex((k) => k.id === candidate.id);
          if (idx >= 0) parentKids.splice(idx, 1);
        }
      }
      roots.push(candidate);
      markReachable(candidate);
    }
  }

  return { byId, children, roots };
}

/**
 * Computes a tidy top-down branching cladogram layout with collapsible subtrees.
 */
export function computeBranchingTreeLayout(
  clades: readonly CladeNode[],
  collapsedIds: ReadonlySet<number> = new Set(),
): BranchingTreeLayout {
  if (clades.length === 0) {
    return {
      nodes: [],
      edges: [],
      width: BASE_WIDTH,
      height: 220,
      maxDepth: 0,
    };
  }

  const { byId, children, roots } = buildCladeForest(clades);

  interface SubtreeMeta {
    descendantCount: number;
    livingDescendantCount: number;
    hasLivingDescendant: boolean;
    visibleLeafSpan: number;
  }
  const meta = new Map<number, SubtreeMeta>();
  const analyzing = new Set<number>();

  const analyze = (node: CladeNode): SubtreeMeta => {
    const cached = meta.get(node.id);
    if (cached) return cached;
    if (analyzing.has(node.id)) {
      return {
        descendantCount: 0,
        livingDescendantCount: 0,
        hasLivingDescendant: node.currentPopulation > 0,
        visibleLeafSpan: 1,
      };
    }
    analyzing.add(node.id);

    const kids = children.get(node.id) ?? [];
    const isCollapsed = kids.length > 0 && collapsedIds.has(node.id);
    let descendantCount = 0;
    let livingDescendantCount = 0;
    let visibleLeafSpan = 0;

    for (const child of kids) {
      if (analyzing.has(child.id)) continue;
      const m = analyze(child);
      descendantCount += 1 + m.descendantCount;
      livingDescendantCount += (child.currentPopulation > 0 ? 1 : 0) + m.livingDescendantCount;
      if (!isCollapsed) {
        visibleLeafSpan += m.visibleLeafSpan;
      }
    }

    analyzing.delete(node.id);
    const result: SubtreeMeta = {
      descendantCount,
      livingDescendantCount,
      hasLivingDescendant: node.currentPopulation > 0 || livingDescendantCount > 0,
      visibleLeafSpan: kids.length === 0 || isCollapsed ? 1 : Math.max(1, visibleLeafSpan),
    };
    meta.set(node.id, result);
    return result;
  };

  for (const r of roots) {
    analyze(r);
  }

  const nodes: TreePositionedNode[] = [];
  const positionedById = new Map<number, TreePositionedNode>();
  let nextLeafSlot = 0;
  let maxDepth = 0;

  const place = (node: CladeNode, depth: number): TreePositionedNode => {
    const existing = positionedById.get(node.id);
    if (existing) return existing;

    if (depth > maxDepth) maxDepth = depth;
    const kids = (children.get(node.id) ?? []).filter((child) => !positionedById.has(child.id));
    const isCollapsed = kids.length > 0 && collapsedIds.has(node.id);
    const m = meta.get(node.id)!;

    let x: number;
    if (kids.length === 0 || isCollapsed) {
      x = TREE_PAD_X + nextLeafSlot * NODE_STEP_X;
      nextLeafSlot++;
    } else {
      const placedKids: TreePositionedNode[] = [];
      for (const child of kids) {
        if (positionedById.has(child.id)) continue;
        placedKids.push(place(child, depth + 1));
      }
      if (placedKids.length === 0) {
        x = TREE_PAD_X + nextLeafSlot * NODE_STEP_X;
        nextLeafSlot++;
      } else {
        x = 0.5 * (placedKids[0].x + placedKids[placedKids.length - 1].x);
      }
    }

    const y = TREE_PAD_Y + depth * LEVEL_STEP_Y;
    const parent =
      node.parentId !== null && node.parentId !== node.id ? byId.get(node.parentId) : undefined;
    const positioned: TreePositionedNode = {
      clade: node,
      x,
      y,
      depth,
      childCount: kids.length,
      isCollapsed,
      hiddenDescendantCount: isCollapsed ? m.descendantCount : 0,
      hiddenLivingCount: isCollapsed ? m.livingDescendantCount : 0,
      hasLivingDescendant: m.hasLivingDescendant,
      traitBadges: computeTraitDivergenceBadges(node, parent),
    };
    nodes.push(positioned);
    positionedById.set(node.id, positioned);
    return positioned;
  };

  for (let i = 0; i < roots.length; i++) {
    place(roots[i], 0);
    if (i < roots.length - 1) {
      nextLeafSlot += 0.35;
    }
  }

  const edges: TreeBranchEdge[] = [];
  for (const node of nodes) {
    if (node.clade.parentId === null || node.clade.parentId === node.clade.id) continue;
    const parent = positionedById.get(node.clade.parentId);
    if (!parent) continue;
    edges.push({
      parentId: parent.clade.id,
      childId: node.clade.id,
      x1: parent.x,
      y1: parent.y + TREE_NODE_HALF_H,
      x2: node.x,
      y2: node.y - TREE_NODE_HALF_H,
      isAlivePath: node.hasLivingDescendant,
      childPopulation: node.clade.currentPopulation,
      diet: node.clade.diet,
    });
  }

  const maxX = nodes.reduce((acc, n) => Math.max(acc, n.x), TREE_PAD_X);
  return {
    nodes,
    edges,
    width: Math.max(BASE_WIDTH, maxX + TREE_PAD_X),
    height: Math.max(220, TREE_PAD_Y * 2 + maxDepth * LEVEL_STEP_Y + TREE_NODE_HALF_H),
    maxDepth,
  };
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

  const { byId, children, roots } = buildCladeForest(clades);

  let maxTick = Math.max(1, currentTick);
  for (const clade of byId.values()) {
    if (clade.birthTick > maxTick) maxTick = clade.birthTick;
    if (clade.extinctionTick !== null && clade.extinctionTick > maxTick) {
      maxTick = clade.extinctionTick;
    }
  }

  const ordered: CladeNode[] = [];
  const visited = new Set<number>();
  const visit = (node: CladeNode): void => {
    if (visited.has(node.id)) return;
    visited.add(node.id);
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
    if (node.clade.parentId === null || node.clade.parentId === node.clade.id) continue;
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
