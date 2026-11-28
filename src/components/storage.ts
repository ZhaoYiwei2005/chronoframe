/**
 * [Person 4 — feat/ui-story]
 * LocalStorage helper for the "intro already seen" flag.
 * Wrapped in try/catch: storage can be blocked, and the game must still run.
 * (Level progress and best times are optional proposals, not added yet.)
 */

const INTRO_SEEN_KEY = 'chronoframe.introSeen.v1';

export function hasSeenIntro(): boolean {
  try {
    return window.localStorage.getItem(INTRO_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markIntroSeen(): void {
  try {
    window.localStorage.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    // Storage unavailable: the intro simply plays again next time.
  }
}
