"""Concept mockup for CHRONOFRAME Level 5 (from the team's sketch). Scripted, not engine footage.

Echo's moves and every timer are simulated at 240 Hz, so the numbers in level5.md are checked:
the 5s ladder, the 10s PAST budget for gate F, the laser bays and the final PAST jump.
Usage: python make_level5_demo.py OUT_DIR            -> level5_concept.mp4 + .gif
       python make_level5_demo.py OUT_DIR still T..  -> PNG stills at world times T
"""
import os
import sys

import imageio.v2 as imageio
import numpy as np
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1]
W, H, S, FPS = 1080, 860, 1.0, 30
PX, PY, PW, PH = 180, 70, 720, 700          # PRESENT content = world origin
SANS = '/System/Library/Fonts/SFNS.ttf'
MONO = '/System/Library/Fonts/SFNSMono.ttf'
INK, MUTED, DANGER = (30, 41, 59), (100, 116, 139), (225, 29, 72)
SLATE = (71, 85, 105)
# colour match: each trigger shares a colour with what it controls
ORANGE = (234, 88, 12)      # switch B  -> ladder 5 (and starts A)
GREEN = (22, 163, 74)       # plate D   -> gate F
BLUE = (37, 99, 235)        # plate E   -> laser I
GOLD = (202, 138, 4)        # switch 9  -> portal 12, lasers H, gate C, A back
PAL = {
    'present': dict(bg=(231, 239, 239), grid=(15, 118, 110, 20), fill=(203, 217, 216), stroke=(15, 118, 110), accent=(13, 148, 136)),
    'past': dict(bg=(247, 235, 216), grid=(180, 83, 9, 20), fill=(232, 210, 176), stroke=(217, 119, 6), accent=(217, 119, 6)),
    'future': dict(bg=(237, 232, 247), grid=(109, 40, 217, 20), fill=(216, 206, 240), stroke=(109, 40, 217), accent=(124, 58, 237)),
}
OFF = {'present': 0.0, 'past': -10.0, 'future': 2.0}
WSIZE = {'past': (200, 150), 'future': (240, 140)}
NAMES = {'present': 'PRESENT.exe', 'past': 'PAST.exe', 'future': 'FUTURE.exe'}
_fonts = {}


def font(sz, mono=False, bold=False):
    key = (sz, mono, bold)
    if key not in _fonts:
        f = ImageFont.truetype(MONO if mono else SANS, int(sz * S))
        if bold:
            try:
                f.set_variation_by_name('Bold')
            except Exception:
                pass
        _fonts[key] = f
    return _fonts[key]


class Pen:
    def __init__(self, img, ox=0, oy=0):
        self.d = ImageDraw.Draw(img, 'RGBA')
        self.ox, self.oy = ox, oy

    def p(self, x, y):
        return ((x + self.ox) * S, (y + self.oy) * S)

    def rect(self, x, y, w, h, fill=None, outline=None, width=1, r=0):
        a, b = self.p(x, y), self.p(x + w, y + h)
        if r:
            self.d.rounded_rectangle([a, b], r * S, fill=fill, outline=outline, width=max(1, int(width * S)))
        else:
            self.d.rectangle([a, b], fill=fill, outline=outline, width=max(1, int(width * S)))

    def line(self, pts, fill, width=1):
        self.d.line([self.p(*q) for q in pts], fill=fill, width=max(1, int(width * S)))

    def poly(self, pts, fill, outline=None):
        self.d.polygon([self.p(*q) for q in pts], fill=fill, outline=outline)

    def ellipse(self, cx, cy, rx, ry, fill=None, outline=None, width=1):
        self.d.ellipse([self.p(cx - rx, cy - ry), self.p(cx + rx, cy + ry)], fill=fill, outline=outline, width=max(1, int(width * S)))

    def text(self, x, y, s, f, fill, anchor='la'):
        self.d.text(self.p(x, y), s, font=f, fill=fill, anchor=anchor)


def ease(p):
    return p * p * (3 - 2 * p)


def path(t, keys):
    if t <= keys[0][0]:
        return keys[0][1], keys[0][2]
    for a, b in zip(keys, keys[1:]):
        if t <= b[0]:
            p = ease((t - a[0]) / max(1e-9, b[0] - a[0]))
            return a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p
    return keys[-1][1], keys[-1][2]


# ------------------------------------------------------------------ level geometry (world px)
F1, F2, F3, SLAB = 610, 400, 190, 18         # floor tops (sketch: level 1 / 2 / 3)
STATIC = [(0, F1, 150, 90), (470, F1, 250, 90),                              # ledge 11, right block
          (0, F2, 40, SLAB), (100, F2, 370, SLAB), (510, F2, 210, SLAB),     # floor 2 (gap 40-100, hole C 470-510)
          (0, F3, 150, SLAB), (190, F3, 530, SLAB)]                          # floor 3 (hole F 150-190)
HOLE_F, HOLE_C = (150, 190), (470, 510)
A_W, A_H, A_X1, A_X2, A_V, A_VBACK = 100, 12, 155, 310, 32, 80
B_RECT = (210, 520, 30, 10)
LADDER5 = (478, F2, 24, F1 - F2)
LADDER_L = (158, F3, 24, F2 - F3)
PED = (430, F2 - 24)                          # box (with balloon) starts here: point 6
BOX_ON_D = (306, F2 - 24)
D_RECT, E_RECT = (300, F2 - 4, 40, 4), (300, F3 + SLAB, 40, 4)
BOX_Y_E = F3 + SLAB + 4 + 50                  # box top when the balloon touches E
RISE_V = (BOX_ON_D[1] - BOX_Y_E) / 4.0        # 4s from D to E
LASER_I = (205, 0, 10, F3)
BAYS_X0, BAY_W = 250, 44                      # 5 bays: 250-470
SW9 = (430, F3 - 4, 20, 4)                    # switch 9 inside the exit bay
PORTAL = (640, F1 - 78, 36, 78)
SAVE_X = 515
SPIKES = [(150, 680, 320, 20), (20, F3 - 18, 110, 18)]
H_MOVE1, H_HOLD1, H_MOVE2, H_HOLD2 = 2.0, 2.8, 3.6, 4.4     # phase boundaries (s after laser I goes off)
SAFE1, SAFE2 = 3, 1                           # random per attempt in the game; fixed for the demo
FUT1, FUT2, FUT3 = (240, 540), (296, 80), (296, 0)
PAST_D, PAST_A = (230, 300), (290, 540)

EV = {}                                       # event -> world time
HIST = []                                     # (t, x, y) of Echo
WK = {'past': [(0, -200, 300)], 'future': [(0, 730, 560)]}
DRAGS = []                                    # (mode, t0, t1) for the cursor


def known(k, now):
    return k in EV and now >= EV[k] - 1e-9


def win_xy(mode, t):
    return path(t, WK[mode])


def win_rect(mode, t):
    x, y = win_xy(mode, t)
    return x, y, *WSIZE[mode]


def drag(mode, to, dur, t):
    x, y = win_xy(mode, t)
    WK[mode].append((t, x, y))
    WK[mode].append((t + dur, *to))
    DRAGS.append((mode, t, t + dur))


def owner(x, y, t):
    for m in ('future', 'past'):
        wx, wy, ww, wh = win_rect(m, t)
        if wx <= x < wx + ww and wy <= y < wy + wh:
            return m
    return 'present'


def echo_at(t):
    lo, hi = 0, len(HIST) - 1
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if HIST[mid][0] <= t:
            lo = mid
        else:
            hi = mid - 1
    return HIST[lo][1], HIST[lo][2]


def a_x(tl, now):
    if not known('B', now) or tl < EV['B']:
        return A_X1
    x = min(A_X2, A_X1 + A_V * (tl - EV['B']))
    if known('9', now) and tl >= EV['9']:
        x0 = min(A_X2, A_X1 + A_V * (EV['9'] - EV['B']))
        x = max(A_X1, x0 - A_VBACK * (tl - EV['9']))
    return x


def box_at(tl, now):
    if not known('pick', now) or tl < EV['pick']:
        return PED[0], PED[1], 'ped'
    if not known('drop', now) or tl < EV['drop']:
        ex, ey = echo_at(min(tl, now))
        return ex + 1, ey - 24, 'carried'
    if not known('rel', now) or tl < EV['rel']:
        return BOX_ON_D[0], BOX_ON_D[1], 'onD'
    y = BOX_ON_D[1] - RISE_V * (tl - EV['rel'])
    if y <= BOX_Y_E:
        return BOX_ON_D[0], BOX_Y_E, 'atE'
    return BOX_ON_D[0], y, 'rising'


def d_pressed(now):        # plate D counts in whichever window covers it
    m = owner(320, F2 - 2, now)
    return box_at(now + OFF[m], now)[2] == 'onD'


def e_pressed(now):
    m = owner(320, E_RECT[1] + 2, now)
    return box_at(now + OFF[m], now)[2] == 'atE'


def f_open(now):
    return d_pressed(now)


def laser_i_on(now):
    return not e_pressed(now)


def ladder5(now):          # time-locked
    return known('B', now) and now < EV['B'] + 5.0


def c_open(now):           # time-locked
    return not known('9', now)


def portal_open(now):
    return known('9', now)


def h_phase(tl, now):
    return tl - EV['H'] if known('H', now) and tl >= EV['H'] else None


def bay_active(i, tl, now):
    if known('9', now) and tl >= EV['9']:
        return False
    p = h_phase(tl, now)
    if p is None:
        return True
    if p < H_MOVE1:
        return i == 4
    if p < H_HOLD1:
        return i != SAFE1
    if p < H_MOVE2:
        return i in (0, 4)
    if p < H_HOLD2:
        return i != SAFE2
    return i == 0


def overlap(a, b):
    return a[0] < b[0] + b[2] and a[0] + a[2] > b[0] and a[1] < b[1] + b[3] and a[1] + a[3] > b[1]


# ------------------------------------------------------------------ simulation
DT = 1 / 240
G, JV, MS, MAXF, CLIMB = 1350, -380, 145, 720, 210


class Echo:
    x, y, vy = 40.0, F1 - 40.0, 0.0
    grounded, on_ladder, dead = True, None, None
    support = None


E = Echo()


def candidates(sx, feet, now):
    """Solid tops under column sx (owner taken at the feet): list of (top, kind, vx)."""
    out = []
    for (x, y, w, h) in STATIC:
        if x <= sx < x + w:
            out.append((y, 'static', 0.0))
    if not f_open(now) and HOLE_F[0] <= sx < HOLE_F[1]:
        out.append((F3, 'hatch', 0.0))
    if not c_open(now) and HOLE_C[0] <= sx < HOLE_C[1]:
        out.append((F2, 'hatch', 0.0))
    m = owner(sx, feet + 1, now)
    tl = now + OFF[m]
    ax = a_x(tl, now)
    if ax <= sx < ax + A_W:
        vx = (a_x(tl + 1e-3, now) - ax) / 1e-3
        out.append((F1, 'A-' + m, vx))
    bx, by, st = box_at(tl, now)
    if st in ('onD', 'ped') and bx <= sx < bx + 24:
        out.append((by, 'box-' + m, 0.0))
    return out


def samples():
    return (E.x + 3, E.x + 13, E.x + 23)


def find_support(now):
    feet = E.y + 40
    for sx in samples():
        for top, kind, vx in candidates(sx, feet, now):
            if abs(top - feet) < 0.6:
                return kind, vx, sx
    if E.on_ladder is not None:
        lx, ly, lw, lh = E.on_ladder
        if E.x < lx + lw and E.x + 26 > lx and abs(ly - feet) < 0.6:
            return 'ladder', 0.0, None
    return None


def hazards(now):
    er = (E.x, E.y, 26, 40)
    if E.y > 700:
        return 'fell'
    for s in SPIKES:
        if overlap(er, (s[0] + 4, s[1] + 6, s[2] - 8, s[3] - 6)):
            return 'spikes'
    if laser_i_on(now) and overlap(er, LASER_I):
        return 'laser I'
    for i in range(5):
        hb = (BAYS_X0 + i * BAY_W + 6, 0, BAY_W - 12, F3)
        if not overlap(er, hb):
            continue
        for px in (E.x + 3, E.x + 13, E.x + 23):
            for py in (E.y + 2, E.y + 20, E.y + 38):
                if hb[0] <= px < hb[0] + hb[2] and py < F3:
                    m = owner(px, py, now)
                    if bay_active(i, now + OFF[m], now):
                        return f'laser H bay {i + 1} ({m})'
    return None


def phys(now, move, jump):
    sup = find_support(now) if E.grounded else None
    if E.grounded and sup is None:
        E.grounded, E.vy = False, 0.0
    carry = sup[1] if sup else 0.0
    E.x += (move * MS + carry) * DT
    if jump and E.grounded:
        E.grounded, E.vy, E.on_ladder = False, JV, None
    if not E.grounded:
        E.vy = min(MAXF, E.vy + G * DT)
        ny = E.y + E.vy * DT
        bx, by, bw, bh = B_RECT
        if E.vy < 0 and ny <= by + bh <= E.y + 0.01 and E.x < bx + bw and E.x + 26 > bx:
            EV.setdefault('B', now)
            ny, E.vy = by + bh, 0.0
        if E.vy > 0:
            feet0, feet1, best = E.y + 40, ny + 40, None
            for sx in samples():
                for top, kind, vx in candidates(sx, feet1, now):
                    if feet0 - 0.01 <= top <= feet1 and (best is None or top < best):
                        best = top
            if best is not None:
                ny, E.vy, E.grounded = best - 40, 0.0, True
        E.y = ny
    if E.grounded:
        s = find_support(now)
        E.support = s[0] if s else None
        if s and s[0] != 'ladder':
            E.on_ladder = None
    else:
        E.support = None


# policy steps --------------------------------------------------------------
def T(fn):
    return fn


STEPS = [
    ('wait_t', 0.2), ('drag', 'future', FUT1, 0.9),
    ('wait_t', 1.2), ('walk', 124), ('jump_to', 205),
    ('wait_t', 2.5), ('jump_up',),                                   # into switch B
    ('ride_front',), ('until', lambda t: E.x + 26 >= 405), ('jump_to', 458),
    ('walk', 477), ('climb', LADDER5), ('event', 'save'),
    ('walk', 440), ('event', 'pick'), ('walk', 272), ('event', 'drop'),
    ('jump_to', 305), ('event', 'onbox'),
    ('drag', 'future', FUT2, 0.8),
    ('wait_t', lambda: EV['drop'] + 10.2), ('drag', 'past', PAST_D, 0.7),
    ('wait_t', lambda: EV['drop'] + 11.2),
    ('walk', 157), ('climb', LADDER_L), ('until', lambda t: not laser_i_on(t)),
    ('walk', 216), ('drag', 'future', FUT3, 0.25), ('walk', 222),
    ('until', lambda t: t >= EV['H'] + 0.45), ('walk', 391),          # hold-1 safe bay (seen in FUTURE)
    ('until', lambda t: t >= EV['H'] + H_HOLD1), ('walk', 303),       # hold-2 safe bay
    ('until', lambda t: t >= EV['H'] + H_HOLD2), ('walk', 412),       # exit bay: switch 9
    ('walk', 157), ('until', lambda t: E.y > F3 + SLAB), ('event', 'throughF'),
    ('drag', 'past', PAST_A, 0.8),
    ('until', lambda t: E.grounded), ('walk', 57), ('until', lambda t: E.grounded and E.y + 40 == F1),
    ('event', 'at11'), ('until', lambda t: t >= EV['throughF'] + 0.9),
    ('walk', 124), ('jump_to', 200), ('walk', 229), ('jump_to', 310), ('walk', 384), ('jump_to', 465),
    ('walk', 652),
]


def simulate():
    t, si, st = 0.0, 0, {}
    HIST.append((0.0, E.x, E.y))
    while t < 80:
        move, jump = 0, False
        while si < len(STEPS):
            step = STEPS[si]
            kind = step[0]
            done = False
            if kind == 'wait_t':
                v = step[1]() if callable(step[1]) else step[1]
                done = t >= v
            elif kind == 'drag':
                drag(step[1], step[2], step[3], t)
                done = True
            elif kind == 'event':
                EV[step[1]] = t
                done = True
            elif kind == 'until':
                done = step[1](t)
            elif kind == 'walk':
                d = step[1] - E.x
                if abs(d) <= MS * DT:
                    E.x = float(step[1]) if E.support is None or not E.support.startswith('A') else E.x
                    done = True
                else:
                    move = 1 if d > 0 else -1
            elif kind in ('jump_to', 'jump_up'):
                if not st.get('air'):
                    if E.grounded:
                        jump, st['air'] = True, True
                else:
                    if kind == 'jump_to':
                        d = step[1] - E.x
                        if abs(d) > MS * DT:
                            move = 1 if d > 0 else -1
                    if E.grounded:
                        st.clear()
                        done = True
            elif kind == 'ride_front':
                front = None
                for top, k, vx in candidates(E.x + 23, E.y + 40, t):
                    if k.startswith('A'):
                        m = k[2:]
                        front = a_x(t + OFF[m], t) + A_W
                if front is not None and E.x + 26 < front - 2:
                    move = 1
                else:
                    done = True
            elif kind == 'climb':
                lx, ly, lw, lh = step[1]
                if step[1] is LADDER5 and not ladder5(t):
                    print(f'WARN ladder 5 crumbled under Echo at {t:.2f}')
                    E.dead = 'ladder crumbled'
                    return
                E.grounded, E.vy, E.on_ladder = True, 0.0, step[1]
                E.y -= CLIMB * DT
                if E.y + 40 <= ly:
                    E.y = ly - 40.0
                    done = True
                else:
                    break
            if done:
                si += 1
                if kind in ('walk', 'jump_to', 'jump_up', 'ride_front') and (move or jump):
                    break
                continue
            break
        if si < len(STEPS) and STEPS[si][0] == 'climb' and not (move or jump):
            pass
        else:
            phys(t, move, jump)
        # events derived from state
        if 'onbox' in EV and 'rel' not in EV and not (E.support or '').startswith('box'):
            EV['rel'] = t
        if 'rel' in EV and 'H' not in EV and not laser_i_on(t):
            EV['H'] = t
        if 'H' in EV and '9' not in EV and E.grounded and E.y + 40 == F3 and overlap((E.x, E.y, 26, 40), (SW9[0], SW9[1] - 2, SW9[2], 6)):
            EV['9'] = t
        if portal_open(t) and overlap((E.x, E.y, 26, 40), (PORTAL[0] + 4, PORTAL[1] + 4, PORTAL[2] - 8, PORTAL[3] - 8)):
            EV['clear'] = t
            HIST.append((t, E.x, E.y))
            return
        hz = hazards(t)
        if hz:
            E.dead = hz
            print(f'WARN Echo died: {hz} at t={t:.2f} x={E.x:.1f} y={E.y:.1f} step={STEPS[si] if si < len(STEPS) else None}')
            HIST.append((t, E.x, E.y))
            return
        t += DT
        HIST.append((t, E.x, E.y))
    print('WARN sim timed out at step', STEPS[si] if si < len(STEPS) else None)


simulate()
r = EV.get('rel', 0)
print('events:', {k: round(v, 2) for k, v in sorted(EV.items(), key=lambda kv: kv[1])})
if 'B' in EV and 'save' in EV:
    print(f"floor 1: B {EV['B']:.2f} -> up ladder 5 at {EV['save']:.2f} (crumbles {EV['B'] + 5:.2f}, spare {EV['B'] + 5 - EV['save']:.2f}s)")
if 'drop' in EV and 'rel' in EV:
    print(f"hold on D: {EV['rel'] - EV['drop']:.2f}s (needs >= 10)")
if 'H' in EV:
    print(f"laser I off at rel+{EV['H'] - r:.2f}, switch 9 at rel+{EV.get('9', 0) - r:.2f}, "
          f"through F at rel+{EV.get('throughF', 0) - r:.2f} (F shuts at rel+10, spare {10 - EV.get('throughF', 0) + r:.2f}s)")
if 'clear' in EV:
    print(f"at 11 rel+{EV['at11'] - r:.2f}, portal at rel+{EV['clear'] - r:.2f} "
          f"(PAST copy of A leaves 4 at rel+{EV['9'] + 10 - r:.2f})")


# ------------------------------------------------------------------ video time (skip the 10s hold)
SKIP0 = EV.get('onbox', 9) + 1.0
SKIP1 = EV.get('drop', 9) + 10.0
SKIP_V = 1.4


def world_time(tv):
    if tv < SKIP0:
        return tv
    if tv < SKIP0 + SKIP_V:
        return SKIP0 + (tv - SKIP0) / SKIP_V * (SKIP1 - SKIP0)
    return tv + (SKIP1 - SKIP0) - SKIP_V


# ------------------------------------------------------------------ drawing
def ground(pen, pal, x, y, w, h):
    pen.rect(x, y, w, h, fill=pal['fill'])
    pen.line([(x, y), (x + w, y)], pal['stroke'], 3)


def spikes(pen, x, y, w, h):
    n = max(1, int(w // 18))
    sw = w / n
    for i in range(n):
        pen.poly([(x + i * sw, y + h), (x + i * sw + sw / 2, y), (x + (i + 1) * sw, y + h)], (100, 116, 139))


def ladder(pen, rect, col, alpha=255):
    x, y0, w, h = rect
    c = col + (alpha,)
    pen.line([(x + 2, y0), (x + 2, y0 + h)], c, 3)
    pen.line([(x + w - 2, y0), (x + w - 2, y0 + h)], c, 3)
    for yy in range(int(y0) + 10, int(y0 + h), 16):
        pen.line([(x + 2, yy), (x + w - 2, yy)], c, 2)


def hatch(pen, pal, hole, y, is_open, col):
    x0, x1 = hole
    if is_open:
        pen.line([(x0, y), (x0 + 14, y - 22)], col, 4)          # flap swung up (as in the sketch)
    else:
        pen.rect(x0, y, x1 - x0, SLAB, fill=pal['fill'])
        pen.line([(x0, y), (x1, y)], col, 4)


def box(pen, bx, by):
    pen.line([(bx + 12, by), (bx + 12, by - 16)], SLATE, 1)
    pen.ellipse(bx + 12, by - 33, 13, 17, fill=(239, 68, 68), outline=(185, 28, 28), width=1)
    pen.ellipse(bx + 7, by - 40, 3, 5, fill=(255, 255, 255, 120))
    pen.rect(bx, by, 24, 24, fill=(161, 110, 62), outline=(120, 80, 40), width=1, r=2)
    pen.line([(bx + 2, by + 2), (bx + 22, by + 22)], (120, 80, 40), 1)
    pen.line([(bx + 22, by + 2), (bx + 2, by + 22)], (120, 80, 40), 1)


def tag(pen, x, y, col, label=None):
    pen.ellipse(x, y, 9, 9, fill=(255, 255, 255, 235), outline=col, width=2)
    if label:
        pen.text(x, y, label, font(10, bold=True), col, 'mm')


def world(pen, pal, mode, now, labels):
    tl = now + OFF[mode]
    for r in STATIC:
        ground(pen, pal, *r)
    for s in SPIKES:
        spikes(pen, *s)
    hatch(pen, pal, HOLE_F, F3, f_open(now), GREEN)
    hatch(pen, pal, HOLE_C, F2, c_open(now), GOLD)
    ladder(pen, LADDER_L, SLATE)
    if ladder5(now):
        left = EV['B'] + 5 - now
        ladder(pen, LADDER5, ORANGE, 255 if left > 1 or int(now * 12) % 2 else 90)
    # switch B (hangs under floor 2) and platform A
    bx, by, bw, bh = B_RECT
    pen.line([(bx + bw / 2, F2 + SLAB), (bx + bw / 2, by)], SLATE, 2)
    pen.rect(bx, by, bw, bh, fill=ORANGE if known('B', now) else (253, 186, 116), outline=ORANGE, width=1, r=3)
    ax = a_x(tl, now)
    pen.rect(ax, F1, A_W, A_H, fill=pal['accent'] + (220,), outline=pal['stroke'], width=2, r=4)
    pen.text(ax + A_W / 2, F1 + 6, 'A', font(9, bold=True), (255, 255, 255), 'mm')
    # plates D (green) and E (blue), box + balloon
    bxx, byy, bst = box_at(tl, now)
    pen.rect(*D_RECT, fill=GREEN if bst == 'onD' else (134, 239, 172), r=1)
    pen.rect(*E_RECT, fill=BLUE if bst == 'atE' else (147, 197, 253), r=1)
    pen.rect(PED[0] - 3, F2 - 2, 30, 2, fill=SLATE + (90,))
    box(pen, bxx, byy)
    # laser I (blue, matches E) and lasers H (gold emitters, match switch 9)
    pen.rect(LASER_I[0] - 2, 0, 14, 8, fill=BLUE, r=2)
    if laser_i_on(now):
        pen.rect(LASER_I[0], 8, LASER_I[2], F3 - 8, fill=BLUE + (60,))
        pen.rect(LASER_I[0] + 3, 8, 4, F3 - 8, fill=(219, 234, 254))
    for i in range(5):
        x0 = BAYS_X0 + i * BAY_W
        pen.rect(x0 + 2, 0, BAY_W - 4, 8, fill=GOLD, r=2)
        for yy in range(12, F3, 12):
            pen.line([(x0, yy), (x0, yy + 5)], SLATE + (90,), 1)
        if bay_active(i, tl, now):
            pen.rect(x0 + 8, 8, BAY_W - 16, F3 - 8, fill=DANGER + (55,))
            pen.rect(x0 + BAY_W / 2 - 2, 8, 4, F3 - 8, fill=(255, 241, 242))
    pen.line([(BAYS_X0 + 5 * BAY_W, 12), (BAYS_X0 + 5 * BAY_W, F3)], SLATE + (90,), 1)
    pen.rect(*SW9, fill=GOLD if known('9', now) else (253, 224, 71), outline=GOLD, width=1, r=1)
    # portal 12 (gold: opened by switch 9), SAVE flag
    px_, py_, pw_, ph_ = PORTAL
    if portal_open(now):
        pen.rect(px_, py_, pw_, ph_, fill=(20, 184, 166, 70), outline=(13, 148, 136), width=3, r=12)
    else:
        pen.rect(px_, py_, pw_, ph_, fill=(148, 163, 184, 40), outline=(148, 163, 184), width=2, r=12)
    pen.line([(SAVE_X, F2), (SAVE_X, F2 - 34)], SLATE, 2)
    pen.poly([(SAVE_X, F2 - 34), (SAVE_X + 18, F2 - 28), (SAVE_X, F2 - 22)], GREEN if known('save', now) else (148, 163, 184))
    if labels:
        pen.text(SAVE_X + 22, F2 - 30, 'SAVE', font(9, bold=True), MUTED)
        for lab, y in (('1F', F1), ('2F', F2), ('3F', F3)):
            pen.text(6, y - 14, lab, font(10, bold=True), MUTED)
        for n, x, y, col in ((1, 205, 636, INK), (2, 262, 525, ORANGE), (3, 270, 636, INK), (4, 360, 636, INK),
                             (5, 520, 560, ORANGE), (6, 442, 414, INK), (7, 320, 432, GREEN), (8, 276, 222, BLUE),
                             (9, 440, 206, GOLD), (10, 270, 432, GREEN), (11, 60, 636, INK), (12, 658, 520, GOLD)):
            tag(pen, x, y, col, str(n))
        for s, x, y in (('B', 228, 545), ('C', 490, 386), ('D', 345, 390), ('E', 348, 222), ('F', 132, 176),
                             ('H', 300, 20), ('I', 228, 20)):
            pen.text(x, y, s, font(11, bold=True), MUTED, 'mm')


def window(canvas, mode, now, extra):
    wxw, wyw, ww, wh = win_rect(mode, now)
    wx, wy = PX + wxw, PY + wyw
    pal = PAL[mode]
    pen = Pen(canvas)
    pen.rect(wx + 3, wy - 25 + 7, ww + 2, wh + 26, fill=(15, 23, 42, 26), r=10)
    layer = Image.new('RGB', (int(ww * S), int(wh * S)), pal['bg'])
    lp = Pen(layer, -wxw, -wyw)
    for gx in range(0, 721, 40):
        lp.line([(gx, -100), (gx, 900)], pal['grid'], 1)
    for gy in range(0, 701, 40):
        lp.line([(-100, gy), (800, gy)], pal['grid'], 1)
    world(lp, pal, mode, now, False)
    canvas.paste(layer, (int(wx * S), int(wy * S)))
    pen.rect(wx - 1, wy - 25, ww + 2, 25, fill=(255, 255, 255, 240), r=8)
    pen.rect(wx - 1, wy - 12, ww + 2, 12, fill=(255, 255, 255, 240))
    pen.rect(wx - 1, wy - 25, ww + 2, wh + 26, outline=pal['accent'], width=2, r=8)
    for i in range(3):
        pen.ellipse(wx + 12 + i * 12, wy - 12.5, 3.5, 3.5, fill=(203, 213, 225))
    pen.text(wx + 52, wy - 12.5, NAMES[mode], font(12, bold=True), pal['accent'], 'lm')
    pen.text(wx + ww - 10, wy - 12.5, extra, font(11, mono=True), pal['accent'], 'rm')


def present(canvas, now):
    pal = PAL['present']
    pen = Pen(canvas)
    pen.rect(PX + 3, PY - 18, PW + 2, PH + 26, fill=(15, 23, 42, 26), r=10)
    layer = Image.new('RGB', (PW, PH), pal['bg'])
    lp = Pen(layer)
    for gx in range(0, 721, 40):
        lp.line([(gx, 0), (gx, PH)], pal['grid'], 1)
    for gy in range(0, 701, 40):
        lp.line([(0, gy), (PW, gy)], pal['grid'], 1)
    world(lp, pal, 'present', now, True)
    canvas.paste(layer, (PX, PY))
    pen.rect(PX - 1, PY - 25, PW + 2, 25, fill=(255, 255, 255, 240), r=8)
    pen.rect(PX - 1, PY - 12, PW + 2, 12, fill=(255, 255, 255, 240))
    pen.rect(PX - 1, PY - 25, PW + 2, PH + 26, outline=pal['accent'], width=2, r=8)
    for i in range(3):
        pen.ellipse(PX + 12 + i * 12, PY - 12.5, 3.5, 3.5, fill=(203, 213, 225))
    pen.text(PX + 52, PY - 12.5, NAMES['present'], font(12, bold=True), pal['accent'], 'lm')
    pen.text(PX + PW - 10, PY - 12.5, f't = {now:5.1f}s', font(11, mono=True), pal['accent'], 'rm')


def timers(canvas, now):
    pen = Pen(canvas, PX, PY)
    f = font(11, mono=True, bold=True)
    if ladder5(now):
        pen.text(490, F2 - 48, f'{EV["B"] + 5 - now:.1f}s', f, ORANGE, 'mm')
    if known('rel', now) and f_open(now) and not known('throughF', now):
        left = EV['rel'] + 10 - now
        pen.rect(100, F2 - 160, 112, 20, fill=(255, 255, 255, 225), outline=GREEN, width=1, r=10)
        pen.text(156, F2 - 150, f'F open {left:4.1f}s', f, GREEN, 'mm')


def draw_echo(canvas, x, y, a=255):
    pen = Pen(canvas, PX, PY)
    pen.rect(x, y, 26, 40, fill=INK + (a,), r=6)
    pen.rect(x + 5, y + 9, 16, 8, fill=(94, 234, 212, a), r=3)


def cursor(canvas, x, y):
    pts = [(0, 0), (0, 17), (4.5, 13), (7.5, 20), (10, 19), (7, 12.5), (12.5, 12.5)]
    Pen(canvas).poly([(x + a, y + b) for a, b in pts], (15, 23, 42), outline=(255, 255, 255))


def caption(canvas, text):
    pen = Pen(canvas)
    f = font(15)
    tw = pen.d.textlength(text, font=f) / S
    pen.rect(W / 2 - tw / 2 - 16, 796, tw + 32, 32, fill=(255, 255, 255, 230), outline=(15, 23, 42, 25), r=16)
    pen.text(W / 2, 812, text, f, INK, 'mm')


def captions():
    e = EV
    return [
        (0, 'LEVEL 05 (team sketch) · PAST −10s · FUTURE +2s · up to switch 9, then back down to the portal.'),
        (0.25, 'Put FUTURE (+2s) over the pit.'),
        (1.3, 'Jump onto platform A, then jump into switch B.'),
        (e['B'], 'B starts A’s slow crossing, and ladder 5 (orange) appears for only 5s.'),
        (e['B'] + 0.45, 'Too slow. A exists twice: step onto its FUTURE copy, 2s further along.'),
        (e['B'] + 2.6, 'Jump to ladder 5 and climb before it crumbles.'),
        (e['save'], 'Floor 2 · SAVE. Pick up the balloon box (F).'),
        (e['pick'] + 0.3, 'Drop it on plate D (green): while it sits on D, gate F (green) is open.'),
        (e['onbox'], 'Stand on the box so it can’t float away. FUTURE goes over plate E and the laser tops.'),
        (SKIP1, 'PAST (−10s) over D: after 10s on the box, PAST has seen it sit there.'),
        (e['rel'], 'Step off: the box floats up to plate E (4s). PAST still shows it on D, so F stays open.'),
        (e['H'], 'FUTURE sees the box hit E 2s early: laser I (blue) switches off and lasers H start.'),
        (e['H'] + 0.4, 'Raise FUTURE above Echo: it shows which bay is safe 2s ahead.'),
        (e['9'], 'Switch 9 (gold): portal opens, lasers H off, gate C shuts, A slides back to 1.'),
        (e['9'] + 0.5, 'Back to F before PAST’s 10 seconds run out.'),
        (e['throughF'], f'Through F with {10 - (e["throughF"] - e["rel"]):.1f}s to spare. Drop down to 11.'),
        (e['throughF'] + 0.6, 'PRESENT’s A is back at 1. PAST (−10s) over 4: A is still there in the past.'),
        (e['at11'] + 0.8, 'Jump 1 → 4 → portal 12.'),
    ]


def caption_at(t, caps):
    cur = caps[0][1]
    for t0, s in caps:
        if t >= t0:
            cur = s
    return cur


def bg():
    img = Image.new('RGB', (int(W * S), int(H * S)), (239, 237, 231))
    d = ImageDraw.Draw(img, 'RGBA')
    cx, cy = W * S / 2, H * S * 0.4
    for i in range(40, 0, -1):
        r = i / 40 * W * S * 0.8
        c = 247 - int(i / 40 * 12)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(c, c - 1, c - 6, 255))
    return img


def frame(tv, base, caps, is_world=False):
    now = tv if is_world else world_time(tv)
    canvas = base.copy()
    pen = Pen(canvas)
    pen.text(W / 2, 14, 'LEVEL 05 · from the team sketch', font(15, bold=True), INK, 'mm')
    pen.text(W / 2, 31, 'concept mockup · not engine footage · Echo’s moves and timers are simulated', font(10), MUTED, 'mm')
    present(canvas, now)
    window(canvas, 'past', now, '−10.0s')
    window(canvas, 'future', now, '+2.0s')
    timers(canvas, now)
    x, y = echo_at(now)
    a = 255
    if 'clear' in EV and now > EV['clear']:
        a = int(255 * max(0, 1 - (now - EV['clear']) / 0.3))
    if a > 0:
        draw_echo(canvas, x, y, a)
    caption(canvas, caption_at(now, caps))
    for mode, t0, t1 in DRAGS:
        if t0 - 0.3 <= now <= t1 + 0.15:
            wx, wy = win_xy(mode, min(max(now, t0), t1))
            cursor(canvas, PX + wx + WSIZE[mode][0] / 2, PY + wy - 16)
    if not is_world and SKIP0 <= tv < SKIP0 + SKIP_V:
        al = 235
        pen.rect(PX + 110, 300, 500, 92, fill=(15, 23, 42, al), r=18)
        for k in range(2):
            ox = PX + 150 + k * 18
            pen.poly([(ox, 330), (ox + 16, 342), (ox, 354)], (255, 255, 255))
        pen.text(PX + 200, 342, '10 s later', font(22, bold=True), (255, 255, 255), 'lm')
        pen.text(PX + 150, 372, 'Echo stands on the box for 10 s so PAST (−10 s) has seen it on D. Skipped here.',
                 font(11), (226, 232, 240), 'lm')
    if 'clear' in EV and now > EV['clear'] + 0.1:
        al = int(255 * min(1, (now - EV['clear'] - 0.1) / 0.3))
        f = font(22, bold=True)
        tw = pen.d.textlength('LEVEL 05 SYNCED', font=f) / S
        pen.rect(W / 2 - tw / 2 - 24, 380, tw + 48, 46, fill=PAL['present']['accent'] + (al,), r=23)
        pen.text(W / 2, 403, 'LEVEL 05 SYNCED', f, (255, 255, 255, al), 'mm')
    return canvas


def main():
    base = bg()
    caps = captions()
    end_w = EV['clear'] + 2.2
    duration = end_w - (SKIP1 - SKIP0) + SKIP_V
    frames = [frame(i / FPS, base, caps) for i in range(int(duration * FPS))]
    mp4 = os.path.join(OUT, 'level5_concept.mp4')
    w = imageio.get_writer(mp4, fps=FPS, codec='libx264', quality=8, macro_block_size=8)
    for fr in frames:
        w.append_data(np.asarray(fr))
    w.close()
    gif_frames = [fr.resize((540, 430), Image.LANCZOS).quantize(colors=128, method=Image.Quantize.MEDIANCUT)
                  for fr in frames[::2]]
    gif = os.path.join(OUT, 'level5_concept.gif')
    gif_frames[0].save(gif, save_all=True, append_images=gif_frames[1:], duration=int(2000 / FPS), loop=0, optimize=True)
    print(f'{len(frames)} frames, {duration:.1f}s, mp4 {os.path.getsize(mp4)//1024} KB, gif {os.path.getsize(gif)//1024} KB')


if __name__ == '__main__':
    if E.dead or 'clear' not in EV:
        sys.exit('simulation failed; not rendering')
    if len(sys.argv) > 2 and sys.argv[2] == 'still':
        caps = captions()
        for ts in sys.argv[3:]:
            frame(float(ts), bg(), caps, is_world=True).save(os.path.join(OUT, f'l5_{ts}.png'))
    elif len(sys.argv) > 2 and sys.argv[2] == 'sim':
        pass
    else:
        main()
