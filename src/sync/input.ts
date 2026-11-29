import type { InputState } from '../shared/protocol';

export const EMPTY_INPUT: Readonly<InputState> = Object.freeze({
  left: false, right: false, jump: false, restart: false,
});

const CONTROL_CODES = new Set([
  'KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight', 'KeyW', 'ArrowUp', 'Space', 'KeyR', 'KeyE', 'KeyF',
]);

export function codesToInputState(pressedCodes: ReadonlySet<string>): InputState {
  const state: InputState = {
    left: pressedCodes.has('KeyA') || pressedCodes.has('ArrowLeft'),
    right: pressedCodes.has('KeyD') || pressedCodes.has('ArrowRight'),
    jump: pressedCodes.has('KeyW') || pressedCodes.has('ArrowUp') || pressedCodes.has('Space'),
    restart: pressedCodes.has('KeyR'),
  };
  // Interact is only present while held so the four core actions keep their exact shape.
  if (pressedCodes.has('KeyE') || pressedCodes.has('KeyF')) state.interact = true;
  return state;
}

export function mergeInputStates(sources: Iterable<InputState>): InputState {
  const merged = { ...EMPTY_INPUT };
  for (const source of sources) {
    merged.left ||= source.left;
    merged.right ||= source.right;
    merged.jump ||= source.jump;
    merged.restart ||= source.restart;
    if (source.interact) merged.interact = true;
  }
  if (merged.left && merged.right) merged.left = merged.right = false;
  return merged;
}

export function isInputStateEqual(a: InputState, b: InputState): boolean {
  return a.left === b.left && a.right === b.right && a.jump === b.jump && a.restart === b.restart
    && !!a.interact === !!b.interact;
}

export interface KeyboardTracker {
  getState(): InputState;
  clear(): void;
  dispose(): void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  let element = target as HTMLElement | null;
  while (element) {
    if (element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName?.toUpperCase())) {
      return true;
    }
    element = element.parentElement;
  }
  return false;
}

function ignoreKey(event: KeyboardEvent): boolean {
  return event.isComposing || event.ctrlKey || event.metaKey || event.altKey || isEditableTarget(event.target);
}

/** One tracker per game viewport. Dispose before mounting a replacement. */
export function createKeyboardTracker(onChange: (state: InputState) => void): KeyboardTracker {
  const targetWindow = window;
  const targetDocument = document;
  const pressedCodes = new Set<string>();
  let state: InputState = { ...EMPTY_INPUT };
  let disposed = false;

  const emitChange = () => {
    const next = codesToInputState(pressedCodes);
    if (!isInputStateEqual(state, next)) {
      state = next;
      onChange({ ...next });
    }
  };
  const clear = () => {
    if (pressedCodes.size === 0) return;
    pressedCodes.clear();
    emitChange();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (disposed || !CONTROL_CODES.has(event.code) || ignoreKey(event)) return;
    event.preventDefault();
    if (event.repeat) return;
    pressedCodes.add(event.code);
    emitChange();
  };
  const onKeyUp = (event: KeyboardEvent) => {
    if (disposed || !CONTROL_CODES.has(event.code)) return;
    if (!ignoreKey(event)) event.preventDefault();
    // Even an ignored shortcut/editable keyup must release a previously tracked key.
    if (pressedCodes.delete(event.code)) emitChange();
  };
  const onVisibility = () => { if (targetDocument.hidden) clear(); };

  targetWindow.addEventListener('keydown', onKeyDown);
  targetWindow.addEventListener('keyup', onKeyUp);
  targetWindow.addEventListener('blur', clear);
  targetDocument.addEventListener('visibilitychange', onVisibility);

  return {
    getState: () => ({ ...state }),
    clear,
    dispose() {
      if (disposed) return;
      disposed = true;
      targetWindow.removeEventListener('keydown', onKeyDown);
      targetWindow.removeEventListener('keyup', onKeyUp);
      targetWindow.removeEventListener('blur', clear);
      targetDocument.removeEventListener('visibilitychange', onVisibility);
      clear();
    },
  };
}
