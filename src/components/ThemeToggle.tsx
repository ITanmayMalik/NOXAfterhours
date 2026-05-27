import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

type ThemeMode = 'dark' | 'light';

const STORAGE_KEY = 'nox_theme_mode';

function applyTheme(mode: ThemeMode) {
  document.documentElement.classList.toggle('theme-light', mode === 'light');
  document.documentElement.classList.toggle('theme-dark', mode === 'dark');
  document.documentElement.setAttribute('data-theme', mode);
}

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // localStorage can be unavailable in strict privacy contexts.
  }
  return 'dark';
}

export function initializeSavedTheme() {
  if (typeof document === 'undefined') return;
  applyTheme(getInitialTheme());
}

export default function ThemeToggle({ className = '' }: { className?: string }) {
  const [mode, setMode] = useState<ThemeMode>(() => getInitialTheme());

  useEffect(() => {
    applyTheme(mode);
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Best-effort preference persistence.
    }
  }, [mode]);

  return (
    <button
      type="button"
      onClick={() => setMode(current => current === 'light' ? 'dark' : 'light')}
      className={`theme-toggle inline-flex h-12 w-[84px] items-center rounded-full border border-white/10 bg-black/50 p-1 text-white transition hover:border-white/30 ${className}`}
      aria-label={`Switch to ${mode === 'light' ? 'night' : 'light'} mode`}
      title={`Theme: ${mode === 'light' ? 'Light' : 'Night'}`}
      aria-pressed={mode === 'light'}
    >
      <span className={`theme-toggle-option ${mode === 'light' ? 'is-active' : ''}`} aria-hidden="true">
        <Sun className="h-4 w-4" />
      </span>
      <span className={`theme-toggle-option ${mode === 'dark' ? 'is-active' : ''}`} aria-hidden="true">
        <Moon className="h-4 w-4" />
      </span>
    </button>
  );
}
