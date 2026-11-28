"""CHRONOFRAME intro story — synthesized music/SFX + voiceover, mixed to a mono WAV.

Everything is generated with numpy; voiceover uses macOS `say` unless you drop your own
recordings into --vo-dir as vo1.wav .. vo4.wav (any format ffmpeg can read).
"""
import os
import subprocess
import tempfile
import wave

import numpy as np

import scene as S

SR = 48000

# (slot start, slot end, line) — kept short enough to fit each beat at a natural pace
VO_LINES = [
    (0.45, 3.95, 'One world. One clock. Everything ran in sync, until the fracture.'),
    (4.5, 8.95, 'A clock-skew fault shattered time into three windows, trapping Echo in the Present.'),
    (9.3, 13.95, "Echo can't fix time from inside. Drag Past and Future to stitch reality back together."),
    (14.7, 17.4, 'Chronoframe. Embrace the desync.'),
]


# --------------------------------------------------------------------------- primitives
def t_axis(dur):
    return np.arange(int(dur * SR)) / SR


def env_ad(dur, attack, decay_tau):
    t = t_axis(dur)
    e = np.exp(-np.maximum(0, t - attack) / decay_tau)
    if attack > 0:
        e *= np.minimum(1, t / attack)
    return e


def sine(freq, dur, phase=0.0):
    t = t_axis(dur)
    if callable(freq):
        ph = 2 * np.pi * np.cumsum(freq(t)) / SR
        return np.sin(ph + phase)
    return np.sin(2 * np.pi * freq * t + phase)


def noise(dur, seed=0):
    return np.random.default_rng(seed).uniform(-1, 1, int(dur * SR))


def lowpass(x, cutoff):
    """One-pole low-pass; cutoff may be a scalar or a per-sample array."""
    c = np.broadcast_to(np.asarray(cutoff, dtype=np.float64), x.shape)
    a = 1 - np.exp(-2 * np.pi * c / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += a[i] * (x[i] - acc)
        y[i] = acc
    return y


def highpass(x, cutoff):
    return x - lowpass(x, cutoff)


def add(buf, sig, at, gain=1.0):
    i = int(at * SR)
    if i >= len(buf):
        return
    sig = sig[: len(buf) - i]
    buf[i:i + len(sig)] += sig * gain


def note(f):
    return 440.0 * 2 ** ((f - 69) / 12)


# --------------------------------------------------------------------------- instruments
def tick(pitch=2000, dur=0.05, seed=1):
    return (sine(pitch, dur) * 0.6 + highpass(noise(dur, seed), 3000) * 0.5) * env_ad(dur, 0.001, 0.008)


def pad(freqs, dur, attack=0.8, release=0.6):
    t = t_axis(dur)
    s = sum(np.sin(2 * np.pi * f * t) + 0.5 * np.sin(2 * np.pi * f * 1.003 * t + 1) for f in freqs)
    e = np.minimum(1, t / attack) * np.minimum(1, (dur - t) / release)
    return s / len(freqs) * np.clip(e, 0, 1)


def pluck(f, dur=0.35):
    return (sine(f, dur) + 0.35 * sine(2 * f, dur) + 0.12 * sine(3 * f, dur)) * env_ad(dur, 0.003, 0.09)


def kick(dur=0.22):
    return sine(lambda t: 45 + 90 * np.exp(-t * 30), dur) * env_ad(dur, 0.002, 0.07)


def thump(dur=0.08, seed=3):
    return lowpass(noise(dur, seed), 500) * env_ad(dur, 0.002, 0.02) * 3


def ping(freqs, dur=0.6):
    return sum(sine(f, dur) for f in freqs) / len(freqs) * env_ad(dur, 0.002, 0.15)


def whoosh(dur, f0, f1, seed=5):
    t = t_axis(dur)
    cut = f0 * (f1 / f0) ** (t / dur)
    e = np.sin(np.pi * t / dur) ** 2
    return lowpass(noise(dur, seed), cut) * e * 2.5


def saw_chord(freqs, dur, attack=0.35, release=1.2):
    t = t_axis(dur)
    s = np.zeros_like(t)
    for f in freqs:
        for h in range(1, 7):
            s += np.sin(2 * np.pi * f * h * t * (1 + 0.0015 * (h % 2))) / h
    s /= len(freqs) * 2
    e = np.minimum(1, t / attack) * np.clip((dur - t) / release, 0, 1)
    return s * e


# --------------------------------------------------------------------------- score
def build_music():
    N = int(S.DURATION * SR)
    m = np.zeros(N)

    # Beat 1 — calm pad + steady clock
    add(m, pad([note(48), note(55), note(59), note(64)], S.T_GLITCH + 0.05, 0.9, 0.05), 0, 0.07)
    for k, at in enumerate(np.arange(0.5, S.T_GLITCH, 0.5)):
        add(m, tick(2100 if k % 2 == 0 else 1650, seed=k), at, 0.16)

    # Beat 2 — glitch, crumble, unstable drone and two desynced clocks
    g = 0.45
    crush = np.round(noise(0.35, 11) * 4) / 4 * env_ad(0.35, 0.002, 0.09)
    add(m, crush, S.T_GLITCH, 0.28 * g / 0.45)
    add(m, np.sign(sine(lambda t: 60 + 900 * np.exp(-t * 9), 0.4)) * env_ad(0.4, 0.002, 0.1), S.T_GLITCH, 0.12)
    glass = highpass(noise(0.5, 12), 2500) * env_ad(0.5, 0.001, 0.06)
    glass += sum(sine(f, 0.5) for f in (3150, 4720, 6100)) / 3 * env_ad(0.5, 0.001, 0.12)
    add(m, glass, S.T_GLITCH + 0.02, 0.22)
    rumble = lowpass(noise(0.9, 13), 180) * env_ad(0.9, 0.02, 0.3) * 4
    add(m, rumble, S.T_CRUMBLE, 0.35)
    for j in range(6):
        add(m, thump(seed=20 + j), S.T_CRUMBLE + 0.25 + j * 0.07, 0.18)
    dur = 9.0 - 4.35
    t = t_axis(dur)
    drone = (np.sin(2 * np.pi * 55 * t) + 0.6 * np.sin(2 * np.pi * 58.27 * t) + 0.4 * np.sin(2 * np.pi * 82.4 * t))
    drone *= (0.75 + 0.25 * np.sin(2 * np.pi * 3 * t)) * np.minimum(1, t / 0.5) * np.clip((dur - t) / 0.4, 0, 1)
    add(m, drone, 4.35, 0.09)
    for k, at in enumerate(np.arange(4.6, 9.0, 0.5)):
        add(m, tick(2000, seed=40 + k), at, 0.1)
        add(m, tick(1500, seed=60 + k), at + 0.17 + 0.03 * np.sin(k), 0.07)  # the out-of-sync clock
    add(m, whoosh(0.9, 300, 4000), S.T_SPLIT[0] - 0.1, 0.12)
    for t0 in (6.8, 8.1):
        add(m, np.round(noise(0.15, int(t0 * 10)) * 3) / 3 * env_ad(0.15, 0.001, 0.04), t0, 0.08)
    for at in np.arange(4.3, 12.2, 0.8):  # laser toggles
        add(m, sine(lambda tt: 900 - 500 * tt * 10, 0.06) * env_ad(0.06, 0.001, 0.02), at, 0.03)

    # Beat 3 — pulse, arpeggio, drags & snaps, footsteps, jump
    arp = [note(n) for n in (60, 64, 67, 71, 72, 71, 67, 64, 57, 60, 64, 69, 72, 69, 64, 60,
                             60, 64, 67, 71, 74, 71, 67, 64)]
    for k, at in enumerate(np.arange(9.0, 14.0, 0.25)):
        add(m, pluck(arp[k % len(arp)]), at, 0.09 * min(1, (at - 8.9) / 1.0))
    for at in np.arange(9.5, 14.0, 0.5):
        add(m, kick(), at, 0.28)
    add(m, whoosh(1.5, 400, 7000, seed=7), 12.5, 0.07)
    for (a, b) in (S.T_DRAG1, S.T_DRAG2):
        add(m, whoosh(b - a, 900, 2500, seed=int(a * 10)), a, 0.06)
        add(m, tick(3000, 0.03, seed=int(b * 10)), b, 0.25)
        add(m, ping([note(79), note(84)]), b, 0.2)
    for at in np.arange(S.T_RUN[0], S.T_RUN[1], 0.15):
        add(m, thump(0.05, seed=int(at * 100)), at, 0.08)
    for at in np.arange(S.T_JUMP[1], S.T_PORTAL, 0.15):
        add(m, thump(0.05, seed=int(at * 100)), at, 0.08)
    add(m, sine(lambda tt: 300 + 4000 * tt, 0.16) * env_ad(0.16, 0.003, 0.06), S.T_JUMP[0], 0.12)
    add(m, thump(0.1, seed=99), S.T_JUMP[1], 0.2)

    # Beat 4 — portal shimmer + resolving chord swell
    add(m, whoosh(0.7, 500, 9000, seed=17), S.T_PORTAL - 0.2, 0.14)
    for k, f in enumerate((note(84), note(88), note(91), note(96))):
        add(m, pluck(f, 0.6), S.T_PORTAL + 0.05 + k * 0.06, 0.07)
    chord = saw_chord([note(48), note(55), note(59), note(62), note(64), note(72)], S.DURATION - 14.3, 0.4, 1.3)
    add(m, chord, 14.3, 0.16)
    add(m, pad([note(36)], S.DURATION - 14.3, 0.4, 1.3), 14.3, 0.1)
    return m


# --------------------------------------------------------------------------- voiceover
def _ffmpeg_to_wav(ffmpeg, src, dst):
    subprocess.run([ffmpeg, '-y', '-loglevel', 'error', '-i', src, '-ac', '1', '-ar', str(SR),
                    '-sample_fmt', 's16', dst], check=True)


def _read_wav(path):
    with wave.open(path, 'rb') as w:
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64) / 32768
    return data


def _trim(x, thr=0.01):
    idx = np.where(np.abs(x) > thr)[0]
    return x if len(idx) == 0 else x[max(0, idx[0] - 200): idx[-1] + 2000]


def build_vo(ffmpeg, voice='Samantha', rate=178, vo_dir=None, tmp=None):
    N = int(S.DURATION * SR)
    vo = np.zeros(N)
    tmp = tmp or tempfile.mkdtemp()
    for i, (a, b, line) in enumerate(VO_LINES, 1):
        slot = b - a
        wav = os.path.join(tmp, f'vo{i}.wav')
        custom = None
        if vo_dir:
            for ext in ('wav', 'mp3', 'm4a', 'aiff', 'flac'):
                p = os.path.join(vo_dir, f'vo{i}.{ext}')
                if os.path.exists(p):
                    custom = p
                    break
        if custom:
            _ffmpeg_to_wav(ffmpeg, custom, wav)
            x = _trim(_read_wav(wav))
        else:
            r = rate
            for _ in range(8):
                aiff = os.path.join(tmp, f'vo{i}.aiff')
                subprocess.run(['say', '-v', voice, '-r', str(int(r)), '-o', aiff, line], check=True)
                _ffmpeg_to_wav(ffmpeg, aiff, wav)
                x = _trim(_read_wav(wav))
                if len(x) < SR // 10:
                    raise RuntimeError(f'`say` produced no audio for VO {i} (speech service unavailable?). '
                                       'Use --vo-dir with recorded lines or --no-vo.')
                d = len(x) / SR
                if d <= slot * 0.97:
                    break
                r = r * min(1.08, d / (slot * 0.96))  # small steps: say's pauses don't scale linearly
            print(f'  VO {i}: {len(x) / SR:.2f}s in {slot:.2f}s slot (rate {int(r)} wpm)')
        if len(x) / SR > slot:
            print(f'  ! VO {i} is {len(x) / SR:.2f}s, longer than its {slot:.2f}s slot (will overlap)')
        x = x / (np.max(np.abs(x)) + 1e-9) * 0.9
        add(vo, x, a)
    return vo


def build_mix(path, ffmpeg, voice='Samantha', rate=178, vo_dir=None, with_vo=True):
    music = build_music()
    if with_vo:
        vo = build_vo(ffmpeg, voice, rate, vo_dir)
        act = np.convolve(np.abs(vo), np.ones(SR // 10) / (SR // 10), mode='same')
        duck = 1 - 0.45 * np.clip(act / 0.05, 0, 1)
        duck = np.convolve(duck, np.ones(SR // 20) / (SR // 20), mode='same')
        mixd = music * duck + vo * 0.85
    else:
        mixd = music
    n = len(mixd)
    tail = int(0.6 * SR)
    mixd[n - tail:] *= np.linspace(1, 0, tail)
    mixd = mixd / (np.max(np.abs(mixd)) + 1e-9) * 0.89
    pcm = (mixd * 32767).astype(np.int16)
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
