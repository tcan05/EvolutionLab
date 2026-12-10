import { useState } from 'react';
import {
  FOCUS_CARRION,
  FOCUS_FOOD,
  FOCUS_PREDATOR,
  FOCUS_PREY,
  type AgentSnapshot,
  type BrainActivations,
} from '../../engine/index.ts';
import { BrainDiagram } from './BrainDiagram.tsx';
import { CloseIcon, TargetIcon, TreeIcon } from './Icons.tsx';

interface CreatureInspectorProps {
  agent: AgentSnapshot;
  brain: BrainActivations | null;
  followSelected: boolean;
  analyticsOpen: boolean;
  onToggleFollow: () => void;
  onViewCladeInTree: (cladeId: number) => void;
  onClose: () => void;
}

function focusLabel(kind: AgentSnapshot['focusKind']): string {
  if (kind === FOCUS_FOOD) return 'Seeking food';
  if (kind === FOCUS_PREDATOR) return 'Evading predator';
  if (kind === FOCUS_PREY) return 'Hunting prey';
  if (kind === FOCUS_CARRION) return 'Scavenging carrion';
  return 'Exploring';
}

export function CreatureInspector({
  agent,
  brain,
  followSelected,
  analyticsOpen,
  onToggleFollow,
  onViewCladeInTree,
  onClose,
}: CreatureInspectorProps) {
  const [showBrain, setShowBrain] = useState(true);
  const energyPct = Math.round((agent.energy / Math.max(1, agent.maxEnergy)) * 100);
  const ageSeconds = (agent.ageTicks / 60).toFixed(1);
  const isCarnivore = agent.genome.diet === 'carnivore';

  return (
    <aside
      aria-label={`Organism ${agent.id} inspector`}
      className={`evo-inspector evo-drawer evo-scroll overscroll-contain fixed bottom-16 left-3 2xl:bottom-3 z-20 w-[296px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-3.5 shadow-xl ${
        analyticsOpen
          ? 'max-h-[calc(100dvh-372px)] -translate-y-[296px]'
          : 'max-h-[calc(100dvh-76px)] translate-y-0'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-sm font-semibold text-[var(--text-primary)] evo-tabular truncate">
            Organism #{agent.id}
          </h2>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${
              isCarnivore
                ? 'bg-[var(--trophic-carnivore)]/15 text-[var(--trophic-carnivore)]'
                : 'bg-[var(--trophic-herbivore)]/15 text-[var(--trophic-herbivore)]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 ${
                isCarnivore
                  ? 'rotate-45 rounded-[1px] bg-[var(--trophic-carnivore)]'
                  : 'rounded-full bg-[var(--trophic-herbivore)]'
              }`}
            />
            {isCarnivore ? 'Carnivore' : 'Herbivore'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onToggleFollow}
            aria-pressed={followSelected}
            aria-label="Follow selected organism"
            className={`evo-pressable rounded-md border p-1.5 ${
              followSelected
                ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)] evo-surface-btn'
            }`}
          >
            <TargetIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close creature inspector"
            className="evo-pressable evo-surface-btn rounded-md border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <CloseIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-1 flex items-center justify-between gap-2">
        <p className="evo-mono text-[11px] text-[var(--text-muted)] truncate">
          Gen {agent.generation} · Clade {agent.cladeId} · {focusLabel(agent.focusKind)}
        </p>
        <button
          type="button"
          onClick={() => onViewCladeInTree(agent.cladeId)}
          className="evo-pressable evo-surface-btn inline-flex shrink-0 items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-text)]"
        >
          <TreeIcon className="h-3 w-3" />
          <span>View in Tree</span>
        </button>
      </div>

      <div className="mt-2.5 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
        <span>
          Age <strong className="evo-mono font-medium text-[var(--text-primary)]">{ageSeconds}s</strong>
        </span>
        <span>
          Offspring{' '}
          <strong className="evo-mono font-medium text-[var(--text-primary)]">
            {agent.offspringCount}
          </strong>
        </span>
      </div>

      <div className="mt-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[var(--text-secondary)]">Energy</span>
          <span className="evo-mono text-[var(--text-primary)]">
            {agent.energy.toFixed(1)} / {agent.maxEnergy.toFixed(0)} ({energyPct}%)
          </span>
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
          <div
            className="h-full rounded-full bg-[var(--trophic-herbivore)] transition-[width] duration-150"
            style={{ width: `${Math.min(100, Math.max(0, energyPct))}%` }}
          />
        </div>
      </div>

      <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-[var(--border-subtle)] pt-2 text-xs">
        <div className="flex items-center justify-between">
          <dt className="text-[var(--text-muted)]">Speed</dt>
          <dd className="evo-mono text-[var(--text-primary)]">{agent.genome.traits.speed.toFixed(1)}</dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-[var(--text-muted)]">Size</dt>
          <dd className="evo-mono text-[var(--text-primary)]">{agent.genome.traits.size.toFixed(1)}</dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-[var(--text-muted)]">Vision</dt>
          <dd className="evo-mono text-[var(--text-primary)]">
            {agent.genome.traits.visionRange.toFixed(0)}
          </dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-[var(--text-muted)]">Efficiency</dt>
          <dd className="evo-mono text-[var(--text-primary)]">
            {(agent.genome.traits.energyEfficiency * 100).toFixed(0)}%
          </dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-[var(--text-muted)]">Mut. Rate</dt>
          <dd className="evo-mono text-[var(--text-primary)]">
            {(agent.genome.traits.mutationRate * 100).toFixed(1)}%
          </dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-[var(--text-muted)]">Mut. Str.</dt>
          <dd className="evo-mono text-[var(--text-primary)]">
            {agent.genome.traits.mutationStrength.toFixed(2)}
          </dd>
        </div>
      </dl>

      <div className="mt-2.5 border-t border-[var(--border-subtle)] pt-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">
            Neural Network (12 → 12 → 4)
          </span>
          <button
            type="button"
            aria-expanded={showBrain}
            onClick={() => setShowBrain((v) => !v)}
            className="evo-pressable evo-surface-btn rounded border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            {showBrain ? 'Hide Brain' : 'Show Brain'}
          </button>
        </div>

        {showBrain && (
          <div className="mt-2">
            <BrainDiagram
              diet={agent.genome.diet}
              weights={agent.genome.weights}
              activations={brain}
            />
          </div>
        )}
      </div>
    </aside>
  );
}
