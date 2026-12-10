import { useEffect, useRef, useState } from 'react';
import { CloseIcon, KeyboardIcon } from './sandbox/Icons.tsx';

interface ShortcutGroup {
  readonly title: string;
  readonly items: ReadonlyArray<{ readonly keys: string; readonly description: string }>;
}

const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    title: 'Playback',
    items: [
      { keys: 'Space', description: 'Play / Pause simulation' },
      { keys: '.', description: 'Step forward 1 tick' },
    ],
  },
  {
    title: 'Panels & Views',
    items: [
      { keys: 'T', description: 'Toggle Evolution Tree' },
      { keys: 'A', description: 'Toggle Analytics panel (Sandbox)' },
      { keys: ']', description: 'Toggle Controls drawer (Sandbox)' },
      { keys: '?', description: 'Toggle Shortcuts list' },
      { keys: 'Esc', description: 'Close modal or clear selection' },
    ],
  },
  {
    title: 'Canvas Tools (Sandbox)',
    items: [
      { keys: '1', description: 'Inspect organism' },
      { keys: '2', description: 'Drop food cluster' },
      { keys: '3', description: 'Paint barrier wall' },
      { keys: '4', description: 'Erase barrier wall' },
    ],
  },
  {
    title: 'Navigation',
    items: [
      { keys: 'Scroll', description: 'Zoom at cursor' },
      { keys: 'Drag', description: 'Pan arena or tree' },
    ],
  },
];

export function ShortcutsPopover() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (
        (target instanceof HTMLInputElement && target.type !== 'range') ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Keyboard shortcuts (shortcut ?)"
        className={`evo-pressable inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${
          open
            ? 'border-[var(--accent-solid)]/60 bg-[var(--accent-soft)] text-[var(--accent-text)]'
            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] evo-surface-btn hover:text-[var(--text-primary)]'
        }`}
      >
        <KeyboardIcon className="h-3.5 w-3.5 text-[var(--accent-text)]" />
        <span className="hidden sm:inline">Shortcuts</span>
        <kbd className="evo-mono hidden md:inline rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 text-[10px] text-[var(--text-muted)]">
          ?
        </kbd>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Keyboard shortcuts"
          className="evo-inspector evo-scroll overscroll-contain origin-top-right fixed right-3 top-14 z-[60] w-72 max-w-[calc(100vw-24px)] max-h-[calc(100dvh-72px)] overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 shadow-2xl"
        >
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
            <h2 className="text-xs font-semibold text-[var(--text-primary)]">
              Keyboard Shortcuts
            </h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close shortcuts list"
              className="evo-pressable evo-surface-btn rounded-md border border-[var(--border-subtle)] p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2.5 space-y-3">
            {SHORTCUT_GROUPS.map((group) => (
              <section key={group.title}>
                <h3 className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                  {group.title}
                </h3>
                <ul className="mt-1.5 space-y-1">
                  {group.items.map((item) => (
                    <li
                      key={item.keys}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-[var(--text-secondary)]">{item.description}</span>
                      <kbd className="evo-mono shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-primary)]">
                        {item.keys}
                      </kbd>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
