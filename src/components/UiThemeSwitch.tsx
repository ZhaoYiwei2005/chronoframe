/**
 * [Person 4 — feat/ui-story]
 * Launch Hub toggle between the Classic UI (default) and "Fragments of Memory".
 * Uses only token utilities, so it stays readable whether or not the art loads.
 */

import type { UiTheme } from './uiTheme';

export interface UiThemeSwitchProps {
  theme: UiTheme;
  onChange: (theme: UiTheme) => void;
  className?: string;
}

export function UiThemeSwitch({ theme, onChange, className = '' }: UiThemeSwitchProps) {
  const on = theme === 'fragments';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(on ? 'classic' : 'fragments')}
      className={`flex cursor-pointer items-center gap-2.5 rounded-full border border-line-strong bg-surface-strong px-3.5 py-2 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-ink shadow-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${className}`}
    >
      <span>Fragments of Memory</span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition ${
          on ? 'border-present bg-present' : 'border-line-strong bg-base-alt'
        }`}
      >
        <span
          className={`absolute h-3 w-3 rounded-full shadow-sm transition-transform ${
            on ? 'translate-x-3.5 bg-base' : 'translate-x-0.5 bg-ink'
          }`}
        />
      </span>
      <span aria-hidden="true" className="w-6 text-left text-ink-muted">
        {on ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}
