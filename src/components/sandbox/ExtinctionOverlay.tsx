import { ResetIcon } from './Icons.tsx';

interface ExtinctionOverlayProps {
  tick: number;
  label?: string;
  onReset: () => void;
}

export function ExtinctionOverlay({
  tick,
  label = 'Ecosystem extinct',
  onReset,
}: ExtinctionOverlayProps) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-4">
      <div
        role="alert"
        className="pointer-events-auto evo-inspector max-w-xs rounded-xl border border-[var(--status-famine)]/45 bg-[var(--bg-surface)]/96 p-4 text-center shadow-2xl"
      >
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">{label}</h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
          All organisms were lost by tick <span className="evo-mono text-[var(--text-primary)]">{tick}</span>. Reset to start a fresh run.
        </p>
        <button
          type="button"
          onClick={onReset}
          className="evo-pressable mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-solid)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
        >
          <ResetIcon className="h-3.5 w-3.5" />
          <span>Reset ecosystem</span>
        </button>
      </div>
    </div>
  );
}
