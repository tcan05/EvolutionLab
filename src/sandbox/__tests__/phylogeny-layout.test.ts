import { describe, expect, it } from 'vitest';
import {
  computeBranchingTreeLayout,
  computePhylogenyLayout,
  computeTraitDivergenceBadges,
  filterPhylogenyClades,
  getAncestorChain,
} from '../phylogeny-layout.ts';
import type { CladeNode } from '../../engine/index.ts';

function makeClade(
  id: number,
  parentId: number | null,
  birthTick: number,
  extinctionTick: number | null,
  diet: 'herbivore' | 'carnivore' = 'herbivore',
  traitOverrides?: Partial<CladeNode['founderTraits']>,
): CladeNode {
  return {
    id,
    parentId,
    diet,
    birthTick,
    foundingGeneration: parentId === null ? 0 : 1,
    extinctionTick,
    currentPopulation: extinctionTick === null ? 4 : 0,
    peakPopulation: 6,
    totalBorn: 8,
    divergenceReason: parentId === null ? 'root' : 'traits',
    divergenceDistance: parentId === null ? 0 : 0.3,
    founderTraits: {
      speed: 100,
      size: 10,
      visionRange: 130,
      energyEfficiency: 0.5,
      mutationRate: 0.1,
      mutationStrength: 0.1,
      ...traitOverrides,
    },
  };
}

describe('phylogeny-layout', () => {
  it('handles empty clade arrays gracefully', () => {
    const layout = computePhylogenyLayout([], 0);
    expect(layout.nodes).toEqual([]);
    expect(layout.edges).toEqual([]);
  });

  it('positions branching clades deterministically without overlapping leaf y coordinates', () => {
    const clades: CladeNode[] = [
      makeClade(1, null, 0, null, 'herbivore'),
      makeClade(2, 1, 40, 120, 'herbivore'),
      makeClade(3, 1, 60, null, 'carnivore'),
      makeClade(4, 3, 90, null, 'carnivore'),
    ];

    const layout = computePhylogenyLayout(clades, 200);
    expect(layout.nodes).toHaveLength(4);
    expect(layout.edges).toHaveLength(3);

    // Every node endX >= startX, and living nodes extend further than extinct ones born at same time
    const node2 = layout.nodes.find((n) => n.clade.id === 2)!;
    const node3 = layout.nodes.find((n) => n.clade.id === 3)!;
    expect(node2.startX).toBeLessThan(node2.endX);
    expect(node3.endX).toBeGreaterThan(node2.endX);

    // Distinct y positions across all 4 clades
    const ys = new Set(layout.nodes.map((n) => n.y));
    expect(ys.size).toBe(4);
  });

  it('gracefully handles orphaned clades whose pruned parent is missing', () => {
    const clades: CladeNode[] = [makeClade(10, 999, 50, null)];
    const layout = computePhylogenyLayout(clades, 100);
    expect(layout.nodes).toHaveLength(1);
    expect(layout.edges).toHaveLength(0);
  });

  it('filters clades while preserving ancestor chains and pinned lineages', () => {
    const root = { ...makeClade(1, null, 0, 80, 'herbivore'), peakPopulation: 40 };
    const majorParent = { ...makeClade(2, 1, 20, 120, 'herbivore'), peakPopulation: 8 };
    const minorDeadLeaf = { ...makeClade(3, 2, 30, 50, 'herbivore'), peakPopulation: 1 };
    const liveLeaf = { ...makeClade(4, 2, 60, null, 'herbivore'), currentPopulation: 5, peakPopulation: 7 };
    const minorPinned = { ...makeClade(5, 1, 40, 70, 'herbivore'), peakPopulation: 1 };
    const all = [root, majorParent, minorDeadLeaf, liveLeaf, minorPinned];

    // alive-ancestors keeps living node (4) plus unbroken chain (2, 1), hiding extinct leaves 3 and 5
    expect(filterPhylogenyClades(all, 'alive-ancestors').map((c) => c.id)).toEqual([1, 2, 4]);

    // pinned clade is retained even when extinct and minor
    expect(filterPhylogenyClades(all, 'alive-ancestors', 5).map((c) => c.id)).toEqual([1, 2, 4, 5]);

    // major keeps living + peakPopulation >= 3 + roots (excludes 1-pop extinct leaves 3 and 5)
    expect(filterPhylogenyClades(all, 'major').map((c) => c.id)).toEqual([1, 2, 4]);

    // all retains every recorded clade
    expect(filterPhylogenyClades(all, 'all').map((c) => c.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it('computes non-overlapping branching tree layout with collapse counts, trait badges, and ancestor chains', () => {
    const root = makeClade(1, null, 0, null, 'herbivore');
    const fastChild = makeClade(2, 1, 30, null, 'herbivore', { speed: 170 });
    const carnChild = makeClade(3, 1, 50, null, 'carnivore', { size: 15 });
    const grandChildA = makeClade(4, 3, 90, 150, 'carnivore');
    const grandChildB = makeClade(5, 3, 110, null, 'carnivore');
    const clades = [root, fastChild, carnChild, grandChildA, grandChildB];

    const fullLayout = computeBranchingTreeLayout(clades);
    expect(fullLayout.nodes).toHaveLength(5);
    expect(fullLayout.edges).toHaveLength(4);
    expect(fullLayout.maxDepth).toBe(2);

    // Siblings at depth 1 and depth 2 must not overlap horizontally
    const depth1Xs = fullLayout.nodes.filter((n) => n.depth === 1).map((n) => n.x);
    expect(new Set(depth1Xs).size).toBe(2);
    const depth2Xs = fullLayout.nodes.filter((n) => n.depth === 2).map((n) => n.x);
    expect(new Set(depth2Xs).size).toBe(2);

    // Trait divergence badges reflect phenotypic & diet shifts
    expect(computeTraitDivergenceBadges(root, undefined)).toEqual(['Ancestral']);
    expect(computeTraitDivergenceBadges(fastChild, root)).toContain('+Speed');
    expect(computeTraitDivergenceBadges(carnChild, root)).toContain('→ Carnivore');

    // Collapsing clade 3 hides its 2 children (1 living)
    const collapsedLayout = computeBranchingTreeLayout(clades, new Set([3]));
    expect(collapsedLayout.nodes).toHaveLength(3);
    const collapsedNode = collapsedLayout.nodes.find((n) => n.clade.id === 3)!;
    expect(collapsedNode.isCollapsed).toBe(true);
    expect(collapsedNode.hiddenDescendantCount).toBe(2);
    expect(collapsedNode.hiddenLivingCount).toBe(1);

    // Ancestor chain traces back to root
    expect(Array.from(getAncestorChain(clades, 5)).sort((a, b) => a - b)).toEqual([1, 3, 5]);
  });

  it('handles self-loops, cycles, and duplicate clade IDs without dropping nodes or overflowing', () => {
    const selfLoop = makeClade(1, 1, 0, null);
    const cycleA = makeClade(2, 3, 10, null);
    const cycleB = makeClade(3, 2, 20, null);
    const dupLatest = makeClade(3, 2, 20, 40);
    const clades = [selfLoop, cycleA, cycleB, dupLatest];

    const tree = computeBranchingTreeLayout(clades);
    expect(tree.nodes.map((n) => n.clade.id).sort((a, b) => a - b)).toEqual([1, 2, 3]);

    const timeline = computePhylogenyLayout(clades, 60);
    expect(timeline.nodes.map((n) => n.clade.id).sort((a, b) => a - b)).toEqual([1, 2, 3]);
  });
});
