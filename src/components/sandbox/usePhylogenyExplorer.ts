import { useCallback, useMemo, useState } from 'react';
import type { CladeNode, PhysicalTraits } from '../../engine/index.ts';
import {
  computeBranchingTreeLayout,
  computePhylogenyLayout,
  filterPhylogenyClades,
  getAncestorChain,
  type PhylogenyFilterMode,
} from '../../sandbox/phylogeny-layout.ts';

export const FILTER_OPTIONS: ReadonlyArray<{ id: PhylogenyFilterMode; label: string }> = [
  { id: 'alive-ancestors', label: 'Alive' },
  { id: 'major', label: 'Major' },
  { id: 'all', label: 'All' },
];

export function usePhylogenyExplorer(
  clades: readonly CladeNode[],
  currentTick: number,
  pinnedCladeId: number | null,
  hoveredCladeId: number | null,
  inspectedCladeLiveTraits: PhysicalTraits | null,
) {
  const [filterMode, setFilterMode] = useState<PhylogenyFilterMode>('alive-ancestors');
  const [collapsedIds, setCollapsedIds] = useState<Set<number>>(() => new Set());
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const filterCounts = useMemo(
    () => ({
      'alive-ancestors': filterPhylogenyClades(clades, 'alive-ancestors', pinnedCladeId).length,
      major: filterPhylogenyClades(clades, 'major', pinnedCladeId).length,
      all: clades.length,
    }),
    [clades, pinnedCladeId],
  );

  const visibleClades = useMemo(
    () => filterPhylogenyClades(clades, filterMode, pinnedCladeId),
    [clades, filterMode, pinnedCladeId],
  );

  const treeLayout = useMemo(
    () => computeBranchingTreeLayout(visibleClades, collapsedIds),
    [visibleClades, collapsedIds],
  );

  const timelineLayout = useMemo(
    () => computePhylogenyLayout(visibleClades, currentTick),
    [visibleClades, currentTick],
  );

  const activeId = hoveredCladeId ?? pinnedCladeId;
  const ancestorChain = useMemo(
    () => getAncestorChain(visibleClades, activeId),
    [visibleClades, activeId],
  );

  const inspectedClade = useMemo(() => {
    if (activeId !== null) {
      return clades.find((c) => c.id === activeId) ?? null;
    }
    const living = clades.filter((c) => c.currentPopulation > 0);
    if (living.length === 0) return clades[0] ?? null;
    return living.reduce((best, c) => (c.currentPopulation > best.currentPopulation ? c : best));
  }, [activeId, clades]);

  const parentClade = useMemo(() => {
    if (!inspectedClade || inspectedClade.parentId === null) return null;
    return clades.find((c) => c.id === inspectedClade.parentId) ?? null;
  }, [inspectedClade, clades]);

  const livingRanked = useMemo(
    () =>
      clades
        .filter((c) => c.currentPopulation > 0)
        .sort((a, b) => b.currentPopulation - a.currentPopulation || a.id - b.id),
    [clades],
  );

  const isLiveTraits = activeId !== null && inspectedCladeLiveTraits !== null;
  const traitsToShow = isLiveTraits
    ? inspectedCladeLiveTraits
    : inspectedClade?.founderTraits ?? null;

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const resetAll = useCallback(() => {
    setCollapsedIds(new Set());
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const expandAncestors = useCallback(
    (cladeId: number) => {
      const chain = getAncestorChain(clades, cladeId);
      if (chain.size <= 1) return;
      setCollapsedIds((prev) => {
        if (prev.size === 0) return prev;
        let changed = false;
        const next = new Set(prev);
        for (const id of chain) {
          if (id !== cladeId && next.delete(id)) {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    },
    [clades],
  );

  const toggleCollapse = useCallback((id: number) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const expandAll = useCallback(() => setCollapsedIds(new Set()), []);

  return {
    filterMode,
    setFilterMode,
    collapsedIds,
    zoom,
    setZoom,
    pan,
    setPan,
    filterCounts,
    visibleClades,
    treeLayout,
    timelineLayout,
    activeId,
    ancestorChain,
    inspectedClade,
    parentClade,
    livingRanked,
    isLiveTraits,
    traitsToShow,
    resetView,
    resetAll,
    expandAncestors,
    toggleCollapse,
    expandAll,
  };
}
