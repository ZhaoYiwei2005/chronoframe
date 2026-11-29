/// <reference types="vite/client" />
/**
 * [Person 4 — feat/ui-story]
 * Opt-in "Fragments of Memory" UI preference, shared by the Hub and all three popups.
 * Classic is the default whenever storage is empty, unknown, or blocked.
 */

import { useCallback, useEffect, useLayoutEffect, useState } from 'react';

export type UiTheme = 'classic' | 'fragments';

export const UI_THEME_STORAGE_KEY = 'chronoframe.uiTheme.v1';

const SKY_URL_VAR = '--cf-fragments-sky';

function assetBase(): string {
  return import.meta.env?.BASE_URL ?? '/';
}

export function readUiTheme(): UiTheme {
  try {
    return window.localStorage.getItem(UI_THEME_STORAGE_KEY) === 'fragments' ? 'fragments' : 'classic';
  } catch {
    return 'classic';
  }
}

export function writeUiTheme(theme: UiTheme): void {
  try {
    window.localStorage.setItem(UI_THEME_STORAGE_KEY, theme);
  } catch {
    // Storage unavailable: the choice lasts for this page only.
  }
}

/** Tags this document only; other windows follow through the storage event. */
export function applyUiTheme(theme: UiTheme, doc: Document = document): void {
  const root = doc.documentElement;
  root.dataset.uiTheme = theme;
  if (theme === 'fragments') {
    root.style.setProperty(SKY_URL_VAR, `url("${assetBase()}media/fragments/ruins-sky.png")`);
  } else {
    root.style.removeProperty(SKY_URL_VAR);
  }
}

export function subscribeUiTheme(onChange: (theme: UiTheme) => void): () => void {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === UI_THEME_STORAGE_KEY || event.key === null) {
      onChange(readUiTheme());
    }
  };
  window.addEventListener('storage', handleStorage);
  return () => window.removeEventListener('storage', handleStorage);
}

export function useUiTheme(): [UiTheme, (theme: UiTheme) => void] {
  const [theme, setThemeState] = useState<UiTheme>(readUiTheme);

  useEffect(() => {
    const unsubscribe = subscribeUiTheme(setThemeState);
    // Catch a change written between the initial read and the subscription.
    setThemeState(readUiTheme());
    return unsubscribe;
  }, []);

  useLayoutEffect(() => {
    applyUiTheme(theme);
  }, [theme]);

  const setTheme = useCallback((next: UiTheme) => {
    writeUiTheme(next);
    setThemeState(next);
  }, []);

  return [theme, setTheme];
}
