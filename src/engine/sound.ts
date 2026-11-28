/**
 * [Person 2 — feat/engine]
 * Lightweight zero-dependency Web Audio API synth for ambient BGM & SFX.
 * Safely no-ops in non-browser/test environments (Node).
 */

import type { LevelConfig } from '../shared/types';
import type { WorldSnapshot } from '../shared/protocol';
import { evaluateWorld } from './timeline';

export type SfxName =
  | 'jump'
  | 'crumble'
  | 'lever'
  | 'laser'
  | 'countdown'
  | 'portal'
  | 'death';

const MUTE_STORAGE_KEY = 'chronoframe:muted';
const AUDIO_CHANNEL_NAME = 'chronoframe-audio-v1';
const SFX_COOLDOWN_MS: Record<SfxName, number> = {
  jump: 80,
  crumble: 180,
  lever: 150,
  laser: 240,
  countdown: 260,
  portal: 400,
  death: 250,
};

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let bgmGain: GainNode | null = null;
let sfxGain: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;

let muted = readStoredMute();
let bgmTimer: number | null = null;
let bgmStep = 0;
let bgmActive = false;
const lastPlayedAt = new Map<SfxName, number>();
const stateListeners = new Set<(state: AudioContextState) => void>();

type AudioChannelMsg =
  | { type: 'SFX'; name: SfxName }
  | { type: 'PRESENT_AUDIO_ACTIVE' }
  | { type: 'PRESENT_CLOSED' }
  | { type: 'MUTE'; muted: boolean };

let audioChannel: BroadcastChannel | null = null;
let relayHostActive = false;

function getAudioChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!audioChannel) {
    audioChannel = new BroadcastChannel(AUDIO_CHANNEL_NAME);
  }
  return audioChannel;
}

function postAudioMsg(msg: AudioChannelMsg): void {
  try {
    getAudioChannel()?.postMessage(msg);
  } catch {
    // Ignore channel errors
  }
}

function notifyAudioState(): void {
  const state: AudioContextState = ctx ? ctx.state : 'suspended';
  for (const cb of stateListeners) {
    cb(state);
  }
}

export function getAudioState(): AudioContextState {
  return ctx ? ctx.state : 'suspended';
}

export function subscribeAudioState(cb: (state: AudioContextState) => void): () => void {
  stateListeners.add(cb);
  cb(getAudioState());
  return () => {
    stateListeners.delete(cb);
  };
}

function readStoredMute(): boolean {
  try {
    return typeof localStorage === 'undefined' || localStorage.getItem(MUTE_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

function getAudioContextCtor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function ensureAudioGraph(): AudioContext | null {
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;

  if (!ctx) {
    ctx = new Ctor();
    ctx.addEventListener('statechange', notifyAudioState);
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.95;
    masterGain.connect(ctx.destination);

    bgmGain = ctx.createGain();
    bgmGain.gain.value = 0.28;
    bgmGain.connect(masterGain);

    sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.62;
    sfxGain.connect(masterGain);

    // Pre-generate 0.5s white noise buffer for crumble & death textures
    const len = Math.floor(ctx.sampleRate * 0.5);
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
  }

  return ctx;
}

export function unlockAudio(): void {
  const ac = ensureAudioGraph();
  if (!ac) return;
  if (ac.state === 'suspended') {
    void ac
      .resume()
      .then(() => {
        notifyAudioState();
        if (!relayHostActive) {
          postAudioMsg({ type: 'PRESENT_AUDIO_ACTIVE' });
        }
        if (bgmActive && !muted) {
          scheduleBgmStep();
        }
      })
      .catch(() => {});
  } else {
    notifyAudioState();
    if (!relayHostActive) {
      postAudioMsg({ type: 'PRESENT_AUDIO_ACTIVE' });
    }
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(next: boolean): void {
  muted = next;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0');
    }
  } catch {
    // Ignore storage quota / privacy errors
  }
  if (ctx && masterGain) {
    masterGain.gain.setTargetAtTime(next ? 0 : 0.95, ctx.currentTime, 0.02);
  }
}

export function toggleMute(): boolean {
  setMuted(!muted);
  postAudioMsg({ type: 'MUTE', muted });
  if (!muted) unlockAudio();
  return muted;
}

// ---------------------------------------------------------------------------
// Light Ambient BGM (120 BPM / 500ms step, calm architectural pad + soft tick)
// ---------------------------------------------------------------------------

// Cmaj7 -> Am7 -> Fmaj7 -> G6 (gentle, warm, non-intrusive)
const BGM_CHORDS: readonly number[][] = [
  [261.63, 329.63, 392.0, 493.88],
  [220.0, 261.63, 329.63, 392.0],
  [174.61, 220.0, 261.63, 329.63],
  [196.0, 246.94, 293.66, 329.63],
];

const BGM_ARP_HZ = [523.25, 659.25, 587.33, 659.25, 493.88, 523.25, 587.33, 392.0];

function scheduleBgmStep(): void {
  if (!bgmActive || muted) return;
  const ac = ensureAudioGraph();
  if (!ac || !bgmGain || ac.state !== 'running') return;

  const now = ac.currentTime;
  const step = bgmStep++;

  // Every 8 steps (4.0s): soft warm pad chord
  if (step % 8 === 0) {
    const chord = BGM_CHORDS[Math.floor(step / 8) % BGM_CHORDS.length];
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 780;
    filter.connect(bgmGain);

    for (const freq of chord) {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 3.9);

      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      osc.stop(now + 4.0);
    }
  }

  // Gentle clockwork pulse every 0.5s (alternating high/low)
  {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(step % 2 === 0 ? 1320 : 990, now);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(step % 2 === 0 ? 0.08 : 0.045, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    osc.connect(g);
    g.connect(bgmGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  // Sparse airy bell note on off-beats
  if (step % 2 === 1) {
    const freq = BGM_ARP_HZ[Math.floor(step / 2) % BGM_ARP_HZ.length];
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.06, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    osc.connect(g);
    g.connect(bgmGain);
    osc.start(now);
    osc.stop(now + 0.45);
  }
}

export function startBgm(): void {
  if (typeof window === 'undefined' || bgmActive) return;
  bgmActive = true;
  unlockAudio();
  if (bgmTimer === null) {
    bgmTimer = window.setInterval(scheduleBgmStep, 500);
  }
}

export function stopBgm(): void {
  bgmActive = false;
  if (typeof window !== 'undefined' && bgmTimer !== null) {
    window.clearInterval(bgmTimer);
    bgmTimer = null;
  }
}

export function startAudioRelayHost(): void {
  if (typeof window === 'undefined') return;
  const ch = getAudioChannel();
  relayHostActive = true;
  unlockAudio();
  startBgm();

  if (!ch) return;
  ch.onmessage = (event: MessageEvent<AudioChannelMsg>) => {
    const msg = event.data;
    if (!msg) return;
    if (msg.type === 'SFX' && relayHostActive) {
      playSfx(msg.name);
    } else if (msg.type === 'PRESENT_AUDIO_ACTIVE') {
      relayHostActive = false;
      stopBgm();
    } else if (msg.type === 'PRESENT_CLOSED') {
      relayHostActive = false;
      stopBgm();
    } else if (msg.type === 'MUTE') {
      setMuted(msg.muted);
    }
  };
}

export function stopAudioRelayHost(): void {
  relayHostActive = false;
  stopBgm();
  if (audioChannel) {
    audioChannel.onmessage = null;
  }
}

export function notifyPresentClosed(): void {
  postAudioMsg({ type: 'PRESENT_CLOSED' });
}

// ---------------------------------------------------------------------------
// Sound Effects
// ---------------------------------------------------------------------------

function playTone(
  ac: AudioContext,
  dest: AudioNode,
  opts: {
    type: OscillatorType;
    f0: number;
    f1: number;
    dur: number;
    gain: number;
    delay?: number;
  }
): void {
  const t0 = ac.currentTime + (opts.delay ?? 0);
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(opts.f0, t0);
  if (opts.f1 !== opts.f0) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1), t0 + opts.dur);
  }
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(opts.gain, t0 + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);
  osc.connect(g);
  g.connect(dest);
  osc.start(t0);
  osc.stop(t0 + opts.dur + 0.01);
}

function playNoise(
  ac: AudioContext,
  dest: AudioNode,
  opts: { filterFreq: number; q?: number; dur: number; gain: number }
): void {
  if (!noiseBuffer) return;
  const t0 = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(opts.filterFreq, t0);
  filter.Q.value = opts.q ?? 1.2;

  const g = ac.createGain();
  g.gain.setValueAtTime(opts.gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur);

  src.connect(filter);
  filter.connect(g);
  g.connect(dest);
  src.start(t0);
  src.stop(t0 + opts.dur + 0.01);
}

export function playSfx(name: SfxName): void {
  if (muted) return;
  const ac = ensureAudioGraph();
  if (!ac || !sfxGain) return;
  if (ac.state === 'suspended') {
    void ac.resume().catch(() => {});
  }
  if (ac.state !== 'running') {
    if (!relayHostActive) {
      postAudioMsg({ type: 'SFX', name });
    }
    return;
  }

  const nowMs = performance.now();
  const prevMs = lastPlayedAt.get(name) ?? 0;
  if (nowMs - prevMs < SFX_COOLDOWN_MS[name]) return;
  lastPlayedAt.set(name, nowMs);

  switch (name) {
    case 'jump':
      playTone(ac, sfxGain, { type: 'sine', f0: 270, f1: 540, dur: 0.09, gain: 0.35 });
      break;

    case 'crumble':
      playNoise(ac, sfxGain, { filterFreq: 950, q: 0.9, dur: 0.16, gain: 0.45 });
      playTone(ac, sfxGain, { type: 'triangle', f0: 240, f1: 72, dur: 0.17, gain: 0.4 });
      break;

    case 'lever':
      playTone(ac, sfxGain, { type: 'triangle', f0: 440, f1: 440, dur: 0.05, gain: 0.3 });
      playTone(ac, sfxGain, { type: 'sine', f0: 660, f1: 660, dur: 0.09, gain: 0.32, delay: 0.05 });
      break;

    case 'laser': {
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1600, ac.currentTime);
      filter.frequency.exponentialRampToValueAtTime(320, ac.currentTime + 0.14);
      filter.connect(sfxGain);
      playTone(ac, filter, { type: 'sawtooth', f0: 680, f1: 210, dur: 0.14, gain: 0.28 });
      break;
    }

    case 'countdown':
      playTone(ac, sfxGain, { type: 'sine', f0: 987.77, f1: 987.77, dur: 0.055, gain: 0.25 });
      break;

    case 'death':
      playNoise(ac, sfxGain, { filterFreq: 1800, q: 1.5, dur: 0.22, gain: 0.42 });
      playTone(ac, sfxGain, { type: 'sawtooth', f0: 380, f1: 85, dur: 0.24, gain: 0.32 });
      break;

    case 'portal': {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => {
        playTone(ac, sfxGain!, {
          type: 'sine',
          f0: f,
          f1: f,
          dur: 0.22,
          gain: 0.28,
          delay: idx * 0.06,
        });
      });
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Snapshot transition detector (called from PRESENT.exe loop)
// ---------------------------------------------------------------------------

export function processGameAudio(
  prev: WorldSnapshot,
  next: WorldSnapshot,
  level: LevelConfig
): void {
  if (prev.levelId !== next.levelId) return;

  // Death
  if (!prev.echo.dead && next.echo.dead) {
    playSfx('death');
    return;
  }

  // Portal / Level Clear
  if (!prev.levelCleared && next.levelCleared) {
    playSfx('portal');
    return;
  }

  // Jump
  if (prev.echo.grounded && !next.echo.grounded && next.echo.vy < -100) {
    playSfx('jump');
  }

  // Newly added world events (bridge touched warning pip, lever pulled)
  if (next.eventLog.length > prev.eventLog.length) {
    for (let i = prev.eventLog.length; i < next.eventLog.length; i++) {
      const ev = next.eventLog[i];
      if (ev.type === 'BRIDGE_TOUCHED') playSfx('countdown');
      else if (ev.type === 'LEVER_PULLED' || ev.type === 'PAIR_OBSERVED') playSfx('lever');
    }
  }

  // Evaluate PRESENT world state transitions (bridge crumble, lasers, laser sequences)
  const prevWorld = evaluateWorld(level, prev.worldTime, prev.eventLog, {
    laserSequence: prev.laserSequence,
  });
  const nextWorld = evaluateWorld(level, next.worldTime, next.eventLog, {
    laserSequence: next.laserSequence,
  });

  for (let i = 0; i < nextWorld.bridges.length; i++) {
    const pb = prevWorld.bridges[i];
    const nb = nextWorld.bridges[i];
    if (pb && nb && pb.state !== 'crumbled' && nb.state === 'crumbled') {
      playSfx('crumble');
      break;
    }
  }

  for (let i = 0; i < nextWorld.lasers.length; i++) {
    const pl = prevWorld.lasers[i];
    const nl = nextWorld.lasers[i];
    if (pl && nl && pl.state !== 'firing' && nl.state === 'firing') {
      playSfx('laser');
      break;
    }
  }

  for (let i = 0; i < nextWorld.laserSequences.length; i++) {
    const ps = prevWorld.laserSequences[i];
    const ns = nextWorld.laserSequences[i];
    if (!ps || !ns) continue;
    if (ps.phase !== 'hold' && ns.phase === 'hold') {
      playSfx('laser');
    } else if (
      (ns.phase === 'initial-lock' || ns.phase === 'move') &&
      ns.phaseRemainingSec <= 3.0 &&
      ns.phaseRemainingSec > 0 &&
      Math.ceil(ps.phaseRemainingSec) !== Math.ceil(ns.phaseRemainingSec)
    ) {
      playSfx('countdown');
    }
  }

  // Quantum hazards firing / striking (Level 4)
  for (let i = 0; i < nextWorld.quantumHazards.length; i++) {
    const qh = nextWorld.quantumHazards[i];
    if (qh.phase !== 'active' || qh.visual === 'collapsed-ghost') continue;
    const prevQh = prevWorld.quantumHazards.find(
      (p) => p.zoneId === qh.zoneId && p.cycleIndex === qh.cycleIndex && p.branch === qh.branch
    );
    if (!prevQh || prevQh.phase !== 'active') {
      playSfx('laser');
      break;
    }
  }

  // Portal expiry countdown (last 4 seconds)
  if (level.portalExpireSec !== undefined && !next.levelCleared) {
    const prevRem = Math.max(0, level.portalExpireSec - prev.worldTime);
    const nextRem = Math.max(0, level.portalExpireSec - next.worldTime);
    if (nextRem > 0 && nextRem <= 4.0 && Math.ceil(prevRem) !== Math.ceil(nextRem)) {
      playSfx('countdown');
    }
  }
}
