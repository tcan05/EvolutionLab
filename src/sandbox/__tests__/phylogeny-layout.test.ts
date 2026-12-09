import { describe, expect, it } from 'vitest';
import { computePhylogenyLayout, filterPhylogenyClades } from '../phylogeny-layout.ts';
import type { CladeNode } from '../../engine/index.ts';

function makeClade(
  id: number,
  parentId: number | null,
  birthTick: number,
  extinctionTick: number | null,
  diet: 'herbivore' | 'carnivore' = 'herbivore',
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
    founderTraits: {
      speed: 100,
      size: 10,
      visionRange: 130,
      energyEfficiency: 0.5,
      mutationRate: 0.1,
      mutationStrength: 0.1,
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
});
