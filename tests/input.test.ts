import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';
import {
  EMPTY_INPUT, codesToInputState, createKeyboardTracker, isInputStateEqual, mergeInputStates,
} from '../src/sync/input';
import type { InputState } from '../src/shared/protocol';

const input = (overrides: Partial<InputState> = {}): InputState => ({ left: false, right: false, jump: false, restart: false, ...overrides });

describe('pure input mapping and merging', () => {
  test('empty and unrecognized codes have no actions', () => {
    assert.deepEqual(EMPTY_INPUT, input());
    assert.deepEqual(codesToInputState(new Set(['KeyS', 'KeyQ', 'Enter'])), input());
  });

  test('each documented physical key maps to its action', () => {
    const mappings = {
      KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
      KeyW: 'jump', ArrowUp: 'jump', Space: 'jump', KeyR: 'restart',
    } as const;
    for (const [code, action] of Object.entries(mappings)) {
      assert.deepEqual(codesToInputState(new Set([code])), input({ [action]: true }), code);
    }
  });

  test('multiple physical bindings preserve an action until the last binding releases', () => {
    const codes = new Set(['KeyW', 'ArrowUp', 'Space']);
    codes.delete('KeyW');
    assert.equal(codesToInputState(codes).jump, true);
    codes.delete('ArrowUp');
    assert.equal(codesToInputState(codes).jump, true);
    codes.delete('Space');
    assert.equal(codesToInputState(codes).jump, false);
  });

  test('merges sources with OR while opposite directions cancel across and within sources', () => {
    assert.deepEqual(mergeInputStates([]), input());
    assert.deepEqual(mergeInputStates([input({ left: true }), input({ jump: true, restart: true })]), input({ left: true, jump: true, restart: true }));
    assert.deepEqual(mergeInputStates([input({ left: true }), input({ right: true })]), input());
    assert.deepEqual(mergeInputStates([input({ left: true, right: true, jump: true })]), input({ jump: true }));
  });

  test('releasing one source does not erase another source holding the same action', () => {
    const sources = [input({ left: true, jump: true }), input({ left: true })];
    sources[0] = input();
    assert.deepEqual(mergeInputStates(sources), input({ left: true }));
    assert.deepEqual(sources[1], input({ left: true }));
  });

  test('equality compares every action rather than object identity', () => {
    assert.equal(isInputStateEqual(input(), input()), true);
    for (const action of ['left', 'right', 'jump', 'restart'] as const) {
      assert.equal(isInputStateEqual(input(), input({ [action]: true })), false);
      assert.equal(isInputStateEqual(input({ [action]: true }), input({ [action]: true })), true);
    }
  });
});

class FakeTarget extends EventTarget {
  readonly listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
    if (listener) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type)!.add(listener);
    }
    super.addEventListener(type, listener, options);
  }
  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) {
    if (listener) this.listeners.get(type)?.delete(listener);
    super.removeEventListener(type, listener, options);
  }
  listenerCount() { return [...this.listeners.values()].reduce((sum, listeners) => sum + listeners.size, 0); }
}

class FakeElement {
  readonly tagName: string;
  constructor(tag: string, public parentElement: FakeElement | null = null, private editable?: boolean) { this.tagName = tag.toUpperCase(); }
  get isContentEditable(): boolean { return this.editable ?? this.parentElement?.isContentEditable ?? false; }
  getAttribute(name: string): string | null { return name === 'contenteditable' && this.editable !== undefined ? String(this.editable) : null; }
  closest(selector: string): FakeElement | null {
    for (let element: FakeElement | null = this; element; element = element.parentElement) {
      for (const token of selector.toLowerCase().split(',').map((part) => part.trim())) {
        if (token === element.tagName.toLowerCase()) return element;
        if (token.startsWith('[contenteditable') && element.editable !== undefined && (token === '[contenteditable]' || element.editable)) return element;
      }
    }
    return null;
  }
}

describe('keyboard tracker', { concurrency: false }, () => {
  let originals: Map<string, PropertyDescriptor | undefined>;
  let fakeWindow: FakeTarget;
  let fakeDocument: FakeTarget & { hidden: boolean };
  let changes: InputState[];
  let tracker: ReturnType<typeof createKeyboardTracker>;

  beforeEach(() => {
    originals = new Map(['window', 'document', 'Element', 'HTMLElement'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
    fakeWindow = new FakeTarget();
    fakeDocument = Object.assign(new FakeTarget(), { hidden: false });
    for (const [name, value] of [['window', fakeWindow], ['document', fakeDocument], ['Element', FakeElement], ['HTMLElement', FakeElement]] as const) {
      Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
    }
    changes = [];
    tracker = createKeyboardTracker((state) => changes.push({ ...state }));
  });

  afterEach(() => {
    tracker.dispose();
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });

  function key(type: 'keydown' | 'keyup', code: string, extras: Record<string, unknown> = {}) {
    const event = new Event(type, { cancelable: true });
    const { target, ...properties } = extras;
    Object.assign(event, { code, repeat: false, isComposing: false, ctrlKey: false, metaKey: false, altKey: false }, properties);
    if ('target' in extras) Object.defineProperty(event, 'target', { value: target, configurable: true });
    fakeWindow.dispatchEvent(event);
    return event;
  }

  test('tracks controlled key presses and releases, preventing only controlled game keys', () => {
    assert.equal(key('keydown', 'ArrowLeft').defaultPrevented, true);
    assert.deepEqual(tracker.getState(), input({ left: true }));
    key('keyup', 'ArrowLeft');
    assert.deepEqual(tracker.getState(), input());
    assert.equal(key('keydown', 'KeyQ').defaultPrevented, false);
    assert.deepEqual(changes, [input({ left: true }), input()]);
  });

  test('same-action bindings do not emit duplicate changes or release prematurely', () => {
    key('keydown', 'KeyW');
    key('keydown', 'ArrowUp');
    key('keyup', 'KeyW');
    assert.equal(tracker.getState().jump, true);
    key('keyup', 'ArrowUp');
    assert.deepEqual(changes, [input({ jump: true }), input()]);
  });

  test('repeat, duplicate keydown, untracked keyup, and unknown keys do not emit extra changes', () => {
    key('keydown', 'KeyR');
    key('keydown', 'KeyR', { repeat: true });
    key('keydown', 'KeyR');
    key('keyup', 'KeyA');
    key('keydown', 'KeyS');
    assert.deepEqual(changes, [input({ restart: true })]);
    key('keyup', 'KeyR');
    assert.deepEqual(changes, [input({ restart: true }), input()]);
  });

  test('composition and system shortcuts do not trigger game input or prevent default behavior', () => {
    for (const extras of [{ isComposing: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      assert.equal(key('keydown', 'KeyR', extras).defaultPrevented, false);
    }
    assert.deepEqual(changes, []);
    assert.deepEqual(tracker.getState(), input());
  });

  test('ignores editable controls and descendants, including inherited contenteditable', () => {
    const targets = [
      new FakeElement('input'), new FakeElement('textarea'), new FakeElement('select'),
      new FakeElement('option', new FakeElement('select')),
      new FakeElement('div', null, true), new FakeElement('span', new FakeElement('div', null, true)),
    ];
    for (const target of targets) assert.equal(key('keydown', 'Space', { target }).defaultPrevented, false);
    assert.deepEqual(changes, []);
  });

  test('a previously tracked key is released even when keyup has modifiers or an editable target', () => {
    key('keydown', 'KeyA');
    key('keyup', 'KeyA', { metaKey: true, target: new FakeElement('input') });
    assert.deepEqual(tracker.getState(), input());
    key('keydown', 'Space');
    key('keyup', 'Space', { isComposing: true });
    assert.deepEqual(tracker.getState(), input());
  });

  test('blur clears all held bindings once', () => {
    key('keydown', 'KeyA');
    key('keydown', 'Space');
    fakeWindow.dispatchEvent(new Event('blur'));
    assert.deepEqual(tracker.getState(), input());
    const count = changes.length;
    fakeWindow.dispatchEvent(new Event('blur'));
    assert.equal(changes.length, count);
    assert.deepEqual(changes.at(-1), input());
  });

  test('visibilitychange clears input only when the document is hidden', () => {
    key('keydown', 'KeyD');
    fakeDocument.dispatchEvent(new Event('visibilitychange'));
    assert.equal(tracker.getState().right, true);
    fakeDocument.hidden = true;
    fakeDocument.dispatchEvent(new Event('visibilitychange'));
    assert.deepEqual(tracker.getState(), input());
  });

  test('clear is idempotent and the tracker remains usable afterwards', () => {
    key('keydown', 'KeyA');
    tracker.clear();
    tracker.clear();
    assert.deepEqual(changes, [input({ left: true }), input()]);
    key('keydown', 'KeyD');
    assert.deepEqual(tracker.getState(), input({ right: true }));
  });

  test('getState returns a detached snapshot', () => {
    key('keydown', 'KeyA');
    tracker.getState().left = false;
    assert.equal(tracker.getState().left, true);
  });

  test('dispose clears input, is idempotent, and removes every listener', () => {
    assert.ok(fakeWindow.listenerCount() > 0);
    assert.ok(fakeDocument.listenerCount() > 0);
    key('keydown', 'KeyR');
    tracker.dispose();
    tracker.dispose();
    assert.deepEqual(changes, [input({ restart: true }), input()]);
    assert.deepEqual(tracker.getState(), input());
    assert.equal(fakeWindow.listenerCount(), 0);
    assert.equal(fakeDocument.listenerCount(), 0);
    key('keydown', 'Space');
    fakeWindow.dispatchEvent(new Event('blur'));
    fakeDocument.hidden = true;
    fakeDocument.dispatchEvent(new Event('visibilitychange'));
    assert.deepEqual(changes, [input({ restart: true }), input()]);
  });
});
