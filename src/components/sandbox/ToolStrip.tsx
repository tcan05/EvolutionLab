import type { CanvasTool } from '../../sandbox/sandbox-controller.ts';
import { ChartIcon, EraserIcon, FoodIcon, InspectIcon, TreeIcon, WallIcon } from './Icons.tsx';

interface ToolStripProps {
  activeTool: CanvasTool;
  drawerOpen: boolean;
  analyticsOpen: boolean;
  treeOpen: boolean;
  activeClades: number;
  onSelectTool: (tool: CanvasTool) => void;
  onToggleAnalytics: () => void;
  onToggleTree: () => void;
}

const TOOLS: ReadonlyArray<{
  id: CanvasTool;
  label: string;
  shortcut: string;
  Icon: typeof InspectIcon;
}> = [
  { id: 'inspect', label: 'Inspect', shortcut: '1', Icon: InspectIcon },
  { id: 'drop-food', label: 'Drop Food', shortcut: '2', Icon: FoodIcon },
  { id: 'paint-barrier', label: 'Paint Wall', shortcut: '3', Icon: WallIcon },
  { id: 'erase-barrier', label: 'Erase Wall', shortcut: '4', Icon: EraserIcon },
];

export function ToolStrip({
  activeTool,
  drawerOpen,
  analyticsOpen,
  treeOpen,
  activeClades,
  onSelectTool,
  onToggleAnalytics,
  onToggleTree,
}: ToolStripProps) {
  return (
    <div className="pointer-events-none fixed bottom-3 left-1/2 z-20 -translate-x-1/2">
      <div
        role="toolbar"
        aria-label="Canvas interaction tools"
        className={`pointer-events-auto evo-drawer evo-scroll flex items-center gap-0.5 sm:gap-1 max-w-[calc(100vw-16px)] overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-1 shadow-xl ${
          drawerOpen ? 'sm:-translate-x-40' : 'translate-x-0'
        } ${analyticsOpen ? '-translate-y-[296px]' : 'translate-y-0'}`}
      >
        {TOOLS.map(({ id, label, shortcut, Icon }) => {
          const active = activeTool === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              aria-label={`${label} tool (shortcut ${shortcut})`}
              onClick={() => onSelectTool(id)}
              className={`evo-pressable inline-flex items-center gap-1 sm:gap-1.5 rounded-lg border px-2 py-1.5 sm:px-2.5 text-[11px] sm:text-xs font-medium ${
                active
                  ? 'border-[var(--accent-solid)]/55 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border-transparent text-[var(--text-secondary)] evo-surface-btn hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-nowrap">{label}</span>
              <kbd className="evo-mono hidden md:inline rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1 text-[10px] text-[var(--text-muted)]">
                {shortcut}
              </kbd>
            </button>
          );
        })}

        <span aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-[var(--border-subtle)]" />

        <button
          type="button"
          onClick={onToggleAnalytics}
          aria-expanded={analyticsOpen}
          aria-controls="sandbox-telemetry-panel"
          aria-label="Toggle Analytics panel (shortcut A)"
          className={`evo-pressable inline-flex items-center gap-1 sm:gap-1.5 rounded-lg border px-2 py-1.5 sm:px-2.5 text-[11px] sm:text-xs font-medium ${
            analyticsOpen
              ? 'border-[var(--accent-solid)]/55 bg-[var(--accent-soft)] text-[var(--accent-text)]'
              : 'border-transparent text-[var(--text-secondary)] evo-surface-btn hover:text-[var(--text-primary)]'
          }`}
        >
          <ChartIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
          <span className="whitespace-nowrap">Analytics</span>
          <kbd className="evo-mono hidden md:inline rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1 text-[10px] text-[var(--text-muted)]">
            A
          </kbd>
        </button>

        <button
          type="button"
          onClick={onToggleTree}
          aria-expanded={treeOpen}
          aria-label="Open Evolution Tree (shortcut T)"
          className={`evo-pressable inline-flex items-center gap-1 sm:gap-1.5 rounded-lg border px-2 py-1.5 sm:px-2.5 text-[11px] sm:text-xs font-medium ${
            treeOpen
              ? 'border-[var(--accent-solid)]/55 bg-[var(--accent-soft)] text-[var(--accent-text)]'
              : 'border-transparent text-[var(--text-secondary)] evo-surface-btn hover:text-[var(--text-primary)]'
          }`}
        >
          <TreeIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
          <span className="whitespace-nowrap">Tree</span>
          {activeClades > 0 && (
            <span className="evo-mono rounded bg-[var(--bg-elevated)] px-1 text-[10px] text-[var(--text-secondary)]">
              {activeClades}
            </span>
          )}
          <kbd className="evo-mono hidden md:inline rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1 text-[10px] text-[var(--text-muted)]">
            T
          </kbd>
        </button>
      </div>
    </div>
  );
}
