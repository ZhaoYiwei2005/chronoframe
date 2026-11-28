"""CHRONOFRAME intro story — scene timeline, level geometry and frame renderer.

All layout is in 1280x720 design pixels; drawing is supersampled by SS and downscaled.
The level is a stylised Level 01 ("Broken Bridge"): crumbling bridge over spikes, twin
out-of-phase lasers, SYNC CORE portal. Windows are true "lenses": in lens mode a window
renders the world pixel-aligned to the desktop, exactly like the game.
"""
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1280, 720
FPS = 30
DURATION = 18.0
SS = 2  # supersampling factor (overridden by configure())

SANS = '/System/Library/Fonts/SFNS.ttf'
MONO = '/System/Library/Fonts/SFNSMono.ttf'


def configure(ss):
    global SS
    SS = ss
    _FONTS.clear()
    _BG.clear()


# --------------------------------------------------------------------------- timeline
T_GLITCH = 4.0
T_CRUMBLE = 4.3
T_SPLIT = (5.0, 6.1)
T_CURSOR_IN = 9.1
T_DRAG1 = (9.7, 10.7)      # PAST dragged over the broken bridge
T_DRAG2 = (11.3, 12.2)     # FUTURE dragged over the right laser
T_RUN = (10.9, 12.1)
T_JUMP = (12.85, 13.45)
T_PORTAL = 14.1
T_STACK = (14.3, 15.4)
T_TITLE = 15.0
T_TAGLINE = 16.1

BEATS = [
    # start, end, eyebrow, title, subtitle, eyebrow colour
    (0.3, 3.95, 'CHRONOS KERNEL // SYNCED', 'ONE WORLD. SYNCHRONIZED.',
     'Everything ran on one clock.', (100, 116, 139)),
    (4.35, 8.95, 'ERR_CLOCK_SKEW // OUT OF SYNC', 'THREE FRACTURED MOMENTS.',
     'Time split into three windows. Echo is trapped in the Present.', (225, 29, 72)),
    (9.15, 13.95, 'OPERATOR INTERVENTION', 'DRAG WINDOWS. STITCH REALITY.',
     'Drag PAST and FUTURE across your desktop to overlap timelines.', (100, 116, 139)),
    (14.3, 18.5, 'PROTOCOL READY', None, None, (13, 148, 136)),
]

# --------------------------------------------------------------------------- geometry
K = 0.9                    # world -> desktop scale
WX0, WY0 = 316, 200        # desktop position of world (0, 0)
WORLD_W, WORLD_H = 720, 380
TB = 26                    # window title bar height

R_PRESENT = (316, 200, 648, 342)
R_SIDE_L = (20, 250, 280, 220)
R_SIDE_R = (980, 250, 280, 220)
R_LENS_L = (436, 290, 280, 220)
R_LENS_R = (780, 250, 280, 220)
R_CARD = {
    'past': (196, 300, 230, 136),
    'present': (470, 250, 340, 206),
    'future': (854, 300, 230, 136),
}

LEDGES = [(0, 290, 150, 90), (405, 290, 90, 90), (540, 290, 180, 90)]
BRIDGE = (150, 290, 255, 14)
SPIKES = [(150, 348, 255, 22), (495, 348, 45, 22)]
LASERS = {1: 490, 2: 548}
LASER_TOP, LASER_BOTTOM = 72, 290
LASER_PERIOD = 1.6
LASER_BASE = {1: 4.0, 2: 4.8}  # 0.8s = half a period apart -> never both off in PRESENT
PORTAL = (650, 212, 36, 78)
OFFSET = {'past': -2.0, 'present': 0.0, 'future': 4.0}

INK = (30, 41, 59)
MUTED = (100, 116, 139)
DANGER = (225, 29, 72)

PAL = {
    'past': dict(bg=(247, 235, 216), bg2=(239, 222, 194), gmin=(180, 83, 9, 20), gmaj=(180, 83, 9, 40),
                 accent=(217, 119, 6), amuted=(217, 119, 6, 72), pfill=(232, 210, 176),
                 pinner=(180, 83, 9, 26), pstroke=(217, 119, 6), bfill=(245, 158, 11, 110),
                 bstroke=(180, 83, 9), lcore=(255, 251, 235), lglow=(217, 119, 6), spike=(180, 83, 9)),
    'present': dict(bg=(231, 239, 239), bg2=(218, 229, 229), gmin=(15, 118, 110, 20), gmaj=(15, 118, 110, 38),
                    accent=(13, 148, 136), amuted=(13, 148, 136, 62), pfill=(203, 217, 216),
                    pinner=(15, 23, 42, 16), pstroke=(15, 118, 110), bfill=(13, 148, 136, 80),
                    bstroke=(15, 118, 110), lcore=(255, 255, 255), lglow=(225, 29, 72), spike=(225, 29, 72)),
    'future': dict(bg=(237, 232, 247), bg2=(225, 216, 242), gmin=(109, 40, 217, 20), gmaj=(109, 40, 217, 40),
                   accent=(124, 58, 237), amuted=(124, 58, 237, 66), pfill=(216, 206, 240),
                   pinner=(109, 40, 217, 22), pstroke=(109, 40, 217), bfill=(139, 92, 246, 90),
                   bstroke=(124, 58, 237), lcore=(250, 245, 255), lglow=(147, 51, 234), spike=(124, 58, 237)),
}
TITLE = {'past': 'PAST.exe', 'present': 'PRESENT.exe', 'future': 'FUTURE.exe'}
META = {'past': '-2.0s', 'future': '+4.0s'}


# --------------------------------------------------------------------------- math helpers
def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def prog(t, a, b):
    return clamp((t - a) / (b - a))


def smooth(p):
    return p * p * (3 - 2 * p)


def ease_out(p):
    return 1 - (1 - p) ** 3


def ease_in_out(p):
    return 4 * p ** 3 if p < 0.5 else 1 - (-2 * p + 2) ** 3 / 2


def lerp(a, b, p):
    return a + (b - a) * p


def lerp_t(a, b, p):
    return tuple(lerp(x, y, p) for x, y in zip(a, b))


def fade(t, a, b, f=0.3):
    return smooth(prog(t, a, a + f)) * (1 - smooth(prog(t, b - f, b)))


def rgba(c, a):
    return (c[0], c[1], c[2], int(clamp(a / 255.0) * 255))


def mix(c1, c2, p):
    return tuple(int(lerp(a, b, p)) for a, b in zip(c1, c2))


# --------------------------------------------------------------------------- fonts & pen
_FONTS = {}


def font(px, mono=True, bold=False):
    key = (max(4, int(round(px))), mono, bold)
    f = _FONTS.get(key)
    if f is None:
        try:
            f = ImageFont.truetype(MONO if mono else SANS, key[0])
            if bold:
                try:
                    f.set_variation_by_name('Bold')
                except Exception:
                    pass
        except OSError:
            f = ImageFont.load_default(key[0])
        _FONTS[key] = f
    return f


class Pen:
    """Draws in local units: pixel = (o + v * k) * SS."""

    def __init__(self, img, ox=0.0, oy=0.0, k=1.0):
        self.d = ImageDraw.Draw(img, 'RGBA')
        self.ox, self.oy, self.k = ox, oy, k

    def P(self, x, y):
        return ((self.ox + x * self.k) * SS, (self.oy + y * self.k) * SS)

    def L(self, w):
        return max(1, int(round(w * self.k * SS)))

    def rect(self, x, y, w, h, fill=None, outline=None, width=1.0, r=0.0, corners=None):
        (x0, y0), (x1, y1) = self.P(x, y), self.P(x + w, y + h)
        if x1 - x0 < 1 or y1 - y0 < 1:
            return
        if r > 0:
            rad = min(r * self.k * SS, (x1 - x0) / 2, (y1 - y0) / 2)
            self.d.rounded_rectangle([x0, y0, x1, y1], radius=rad, fill=fill, outline=outline,
                                     width=self.L(width), corners=corners)
        else:
            self.d.rectangle([x0, y0, x1, y1], fill=fill, outline=outline, width=self.L(width))

    def line(self, pts, fill, width=1.0):
        self.d.line([self.P(*q) for q in pts], fill=fill, width=self.L(width))

    def poly(self, pts, fill, outline=None, width=1.0):
        self.d.polygon([self.P(*q) for q in pts], fill=fill)
        if outline:
            self.line(list(pts) + [pts[0]], outline, width)

    def ellipse(self, cx, cy, rx, ry, fill=None, outline=None, width=1.0):
        (x0, y0), (x1, y1) = self.P(cx - rx, cy - ry), self.P(cx + rx, cy + ry)
        if x1 - x0 < 1 or y1 - y0 < 1:
            return
        self.d.ellipse([x0, y0, x1, y1], fill=fill, outline=outline, width=self.L(width))

    def text(self, x, y, s, size, fill, anchor='mm', mono=True, bold=False, tracking=0.0):
        f = font(size * self.k * SS, mono, bold)
        px, py = self.P(x, y)
        if not tracking:
            self.d.text((px, py), s, font=f, fill=fill, anchor=anchor)
            return
        tr = tracking * self.k * SS
        widths = [f.getlength(c) for c in s]
        total = sum(widths) + tr * (len(s) - 1)
        cx = px - {'l': 0, 'm': total / 2, 'r': total}[anchor[0]]
        for c, wd in zip(s, widths):
            self.d.text((cx, py), c, font=f, fill=fill, anchor='l' + anchor[1])
            cx += wd + tr


# --------------------------------------------------------------------------- world state
def laser_on(i, mode, t):
    if t < T_CRUMBLE:
        return False
    lt = t + OFFSET[mode]
    return ((lt - LASER_BASE[i]) % LASER_PERIOD) < LASER_PERIOD / 2


def bridge_tau(mode, t):
    """None = intact, else seconds since the bridge started crumbling in this timeline."""
    if mode == 'past':
        return None  # the Past still remembers the bridge
    lt = t + OFFSET[mode]
    return None if lt < T_CRUMBLE else lt - T_CRUMBLE


def echo_state(t):
    s = dict(x=60.0, y=250.0, facing=1, moving=False, grounded=True, scale=1.0, visible=True)
    if t < 2.6:
        pass
    elif t < 3.8:
        s.update(x=lerp(60, 118, (t - 2.6) / 1.2), moving=True)
    elif t < T_RUN[0]:
        s['x'] = 118
        if 4.4 <= t < 4.72:  # startled hop as the bridge breaks
            p = (t - 4.4) / 0.32
            s.update(y=250 - 14 * math.sin(math.pi * p), grounded=False)
        if 6.6 <= t < 7.5:   # looks back: no way home either
            s['facing'] = -1
    elif t < T_RUN[1]:
        s.update(x=lerp(118, 440, (t - T_RUN[0]) / (T_RUN[1] - T_RUN[0])), moving=True)
    elif t < T_JUMP[0]:
        s['x'] = 440
    elif t < T_JUMP[1]:
        p = (t - T_JUMP[0]) / (T_JUMP[1] - T_JUMP[0])
        s.update(x=lerp(440, 570, p), y=250 - 62 * math.sin(math.pi * p), grounded=False)
    elif t < T_PORTAL:
        s.update(x=lerp(570, 655, (t - T_JUMP[1]) / (T_PORTAL - T_JUMP[1])), moving=True)
    elif t < T_PORTAL + 0.3:
        p = (t - T_PORTAL) / 0.3
        s.update(x=655, y=250 - 8 * p, scale=1 - ease_out(p))
    else:
        s['visible'] = False
    return s


# --------------------------------------------------------------------------- drawing: world
def draw_echo(pen, x, y, t, facing=1, moving=False, grounded=True, scale=1.0):
    if scale <= 0.02:
        return
    cx, cy = x + 13, y + 20

    def q(dx, dy):
        return cx + (dx - 13) * scale, cy + (dy - 20) * scale

    def rr(dx, dy, w, h, r, **kw):
        px, py = q(dx, dy)
        pen.rect(px, py, w * scale, h * scale, r=r * scale, **kw)

    walk = math.sin(t * 16) if moving else 0.0
    bob = -abs(math.cos(t * 16)) * 2 if moving else 0.0
    if grounded:
        sx, sy = q(13, 40)
        pen.ellipse(sx, sy, 10 * scale, 3 * scale, fill=(15, 23, 42, 40))
    leg_top = 29 + bob
    lo = walk * 4 if grounded else -2
    ro = -walk * 4 if grounded else 2
    pen.line([q(9, leg_top), q(9 + lo, 39)], INK, 3 * scale)
    pen.line([q(17, leg_top), q(17 + ro, 39)], INK, 3 * scale)
    rr(7, 18 + bob, 12, 12, 3, fill=(255, 255, 255), outline=INK, width=1.5 * scale)
    rr(6, 17 + bob, 14, 4, 0, fill=(249, 115, 22))
    rr(2, bob, 22, 17, 4, fill=(248, 250, 252), outline=INK, width=1.8 * scale)
    rr(5 + facing * 1.5, bob + 4, 16, 8, 2, fill=(15, 23, 42))
    rr(9 + facing * 2.5, bob + 6, 2.5, 4, 0, fill=(103, 232, 249))
    rr(14.5 + facing * 2.5, bob + 6, 2.5, 4, 0, fill=(103, 232, 249))


def draw_pill(pen, cx, cy, text, color, alpha=1.0):
    if alpha <= 0:
        return
    w = len(text) * 6.4 + 18
    pen.rect(cx - w / 2, cy - 9, w, 18, fill=(255, 255, 255, int(235 * alpha)),
             outline=rgba(color, 255 * alpha), width=1.4, r=6)
    pen.text(cx, cy, text, 10, rgba((15, 23, 42), 255 * alpha), 'mm', bold=True)


def render_world(mode, t, w, h, view, pills=0.0):
    pal = PAL[mode]
    img = Image.new('RGB', (max(1, int(round(w * SS))), max(1, int(round(h * SS)))), pal['bg'])
    ox, oy, k = view
    pen = Pen(img, ox, oy, k)

    # desktop-aligned blueprint grid
    wx0, wx1, wy0, wy1 = -ox / k, (w - ox) / k, -oy / k, (h - oy) / k
    g = 32
    x = math.floor(wx0 / g) * g
    while x <= wx1:
        pen.line([(x, wy0), (x, wy1)], pal['gmaj'] if x % 128 == 0 else pal['gmin'], 1 / k)
        x += g
    y = math.floor(wy0 / g) * g
    while y <= wy1:
        pen.line([(wx0, y), (wx1, y)], pal['gmaj'] if y % 128 == 0 else pal['gmin'], 1 / k)
        y += g
    pen.rect(0, 0, WORLD_W, WORLD_H, outline=pal['amuted'], width=1.5 / k)

    # pit floor, ledges, spikes
    pen.rect(150, 370, 390, 10, fill=mix(pal['pfill'], (40, 40, 60), 0.12))
    for (lx, ly, lw, lh) in LEDGES:
        pen.rect(lx, ly, lw, lh, fill=pal['pfill'])
        for gx in range(lx + 32, lx + lw, 32):
            pen.line([(gx, ly + 4), (gx, ly + lh)], pal['pinner'], 1)
        pen.rect(lx, ly, lw, lh, outline=pal['amuted'], width=1)
        pen.rect(lx, ly - 2, lw, 4, fill=rgba(pal['pstroke'], 50))
        pen.rect(lx, ly, lw, 3, fill=pal['pstroke'])
    for (sx, sy, sw, sh) in SPIKES:
        n = max(1, int(sw // 15))
        st = sw / n
        for i in range(n):
            pen.poly([(sx + i * st, sy + sh), (sx + i * st + st / 2, sy), (sx + (i + 1) * st, sy + sh)],
                     fill=rgba(pal['spike'], 210))
        pen.rect(sx, sy + sh - 3, sw, 3, fill=pal['spike'])

    # brittle bridge
    bx, by, bw, bh = BRIDGE
    tau = bridge_tau(mode, t)
    n = 10
    sw = bw / n
    if tau is None:
        pen.rect(bx, by, bw, bh, fill=pal['bfill'], outline=pal['bstroke'], width=1.5)
        for i in range(1, n):
            pen.line([(bx + i * sw, by + 2), (bx + i * sw, by + bh - 2)], rgba(pal['bstroke'], 120), 1)
    else:
        for i in range(n):
            ti = tau - i * 0.035
            if ti > 0.7:
                continue
            dy = 0.5 * 950 * max(0.0, ti) ** 2
            a = 1 - max(0.0, ti) / 0.7
            jx = (math.sin(i * 7.3) * 6) * max(0.0, ti)
            pen.rect(bx + i * sw + 1 + jx, by + dy, sw - 2, bh, fill=rgba(pal['bfill'], pal['bfill'][3] * a),
                     outline=rgba(pal['bstroke'], 255 * a), width=1.2)
        for sx0 in (bx, bx + bw - 7):  # broken stubs
            pen.rect(sx0, by, 7, bh, fill=pal['bfill'], outline=pal['bstroke'], width=1.2)
    if mode == 'past' and pills > 0:
        draw_pill(pen, 278, 232, '-2.0s  RESTORED', pal['accent'], pills)

    # lasers
    for i, lx in LASERS.items():
        pen.rect(lx - 9, LASER_TOP - 14, 18, 14, fill=INK, r=3)
        pen.rect(lx - 4, LASER_TOP - 2, 8, 4, fill=pal['lglow'])
        if laser_on(i, mode, t):
            pen.line([(lx, LASER_TOP), (lx, LASER_BOTTOM)], rgba(pal['lglow'], 60), 16)
            pen.line([(lx, LASER_TOP), (lx, LASER_BOTTOM)], rgba(pal['lglow'], 170), 7)
            pen.line([(lx, LASER_TOP), (lx, LASER_BOTTOM)], pal['lcore'], 2.5)
            pen.ellipse(lx, LASER_BOTTOM, 10, 3, fill=rgba(pal['lglow'], 150))
        else:
            for yy in range(LASER_TOP + 4, LASER_BOTTOM, 12):
                pen.line([(lx, yy), (lx, min(yy + 6, LASER_BOTTOM))], rgba(pal['lglow'], 90), 1.5)
    if mode == 'future' and pills > 0:
        draw_pill(pen, 612, 112, '+4.0s  SYNCED', pal['accent'], pills)

    # SYNC CORE portal
    px, py, pw, ph = PORTAL
    cx, cy = px + pw / 2, py + ph / 2
    pulse = 1 + 0.05 * math.sin(t * 4)
    pen.ellipse(cx, cy, pw / 2 * pulse + 4, ph / 2 * pulse + 4, outline=(124, 58, 237, 55), width=5)
    for j in range(6):
        f = 1 - j / 6.5
        pen.ellipse(cx, cy, (pw / 2 - 2) * pulse * f, (ph / 2 - 2) * pulse * f,
                    fill=rgba(mix((167, 139, 250), (255, 255, 255), j / 5), lerp(70, 245, j / 5)))
    pen.ellipse(cx, cy, pw / 2 * pulse, ph / 2 * pulse, outline=(124, 58, 237), width=2.5)
    bob = cy + math.sin(t * 3.2) * 4
    pen.poly([(cx, bob - 12), (cx + 9, bob), (cx, bob + 12), (cx - 9, bob)], fill=(255, 255, 255),
             outline=(109, 40, 217), width=1.5)
    pen.text(cx, py - 11, 'SYNC CORE', 9, (76, 29, 149), 'mm', bold=True)

    # Echo
    e = echo_state(t)
    if e['visible']:
        draw_echo(pen, e['x'], e['y'], t, e['facing'], e['moving'], e['grounded'], e['scale'])
        if 4.45 < t < 5.7:  # stranded "!"
            a = fade(t, 4.45, 5.7, 0.15)
            hx, hy = e['x'] + 13, e['y'] - 16
            pen.ellipse(hx, hy, 8, 8, fill=(255, 255, 255, int(240 * a)), outline=rgba(DANGER, 255 * a), width=1.5)
            pen.text(hx, hy, '!', 11, rgba(DANGER, 255 * a), 'mm', bold=True)
    return img


def render_face(mode, w, h, t):
    """Launch-Hub style card face shown in the final lockup."""
    pal = PAL[mode]
    img = Image.new('RGB', (max(1, int(round(w * SS))), max(1, int(round(h * SS)))), pal['bg'])
    pen = Pen(img)
    for gx in range(0, int(w) + 1, 16):
        pen.line([(gx, 0), (gx, h)], pal['gmin'], 1)
    for gy in range(0, int(h) + 1, 16):
        pen.line([(0, gy), (w, gy)], pal['gmin'], 1)
    if mode == 'present':
        s = min(w / 340, h / 206) * 2.1
        draw_echo(pen, w / 2 - 13, h / 2 - 32, t, scale=s)
        pen.text(w / 2, h - 20, 'PRESENT  0.00s', 10, pal['accent'], 'mm', bold=True, tracking=1.5)
    else:
        name = 'PAST' if mode == 'past' else 'FUTURE'
        sub = '-dt  TIME REWIND' if mode == 'past' else '+dt  PHASE SHIFT'
        pen.text(w / 2, h / 2 - 12, name, 20, pal['accent'], 'mm', bold=True, tracking=4)
        pen.text(w / 2, h / 2 + 14, sub, 9.5, MUTED, 'mm', tracking=1.2)
        pen.rect(16, h - 18, w - 32, 4, fill=rgba(pal['accent'], 80), r=2)
    return img


# --------------------------------------------------------------------------- windows
def view_fit(rect, margin=1.0):
    _, _, w, h = rect
    k = min(w / WORLD_W, h / WORLD_H) * margin
    return ((w - WORLD_W * k) / 2, (h - WORLD_H * k) / 2, k)


def view_lens(rect):
    x, y, _, _ = rect
    return (WX0 - x, WY0 - y, K)


def scene_windows(t):
    """Windows in draw order: dicts with mode, rect, view, opacity, glow, face, pills, status."""
    wins = []
    # PRESENT
    if t >= 0.4:
        p = ease_out(prog(t, 0.4, 1.4))
        x, y, w, h = R_PRESENT
        s = lerp(0.94, 1.0, p)
        rect = (x + w * (1 - s) / 2, y + h * (1 - s) / 2, w * s, h * s)
        face = 0.0
        if t >= T_STACK[0]:
            q = ease_in_out(prog(t, *T_STACK))
            rect = lerp_t(R_PRESENT, R_CARD['present'], q)
            face = smooth(prog(t, T_STACK[0] + 0.1, T_STACK[1] - 0.2))
        wins.append(dict(mode='present', rect=rect, view=view_fit(rect), opacity=p, glow=0.0, face=face,
                         pills=0.0))

    for mode, side, lens, drag, phase in (('past', R_SIDE_L, R_LENS_L, T_DRAG1, 0.0),
                                          ('future', R_SIDE_R, R_LENS_R, T_DRAG2, math.pi)):
        if t < T_SPLIT[0]:
            continue
        glow, face, pills, opacity = 0.0, 0.0, 0.0, 1.0
        if t < T_SPLIT[1]:
            p = ease_out(prog(t, *T_SPLIT))
            rect = lerp_t(R_PRESENT, side, p)
            view = view_fit(rect, lerp(1.0, 0.92, p))
            opacity = smooth(clamp(p / 0.35))
        elif t < drag[0]:
            amp = 3 * (1 - smooth(prog(t, drag[0] - 0.5, drag[0])))
            b = amp * math.sin((t - T_SPLIT[1]) * 2 * math.pi * 0.8 + phase)
            rect = (side[0], side[1] + b, side[2], side[3])
            view = view_fit(rect, 0.92)
        elif t < T_STACK[0]:
            p = ease_in_out(prog(t, *drag))
            rect = lerp_t(side, lens, p)
            vf, vl = view_fit(rect, 0.92), view_lens(rect)
            view = lerp_t(vf, vl, p)
            if t < drag[1]:
                glow = 0.5
            else:
                glow = 0.35 + 0.65 * math.exp(-(t - drag[1]) * 5)
                pills = smooth(prog(t, drag[1] + 0.1, drag[1] + 0.4))
        else:
            q = ease_in_out(prog(t, *T_STACK))
            rect = lerp_t(lens, R_CARD[mode], q)
            view = lerp_t(view_lens(rect), view_fit(rect, 0.92), q)
            face = smooth(prog(t, T_STACK[0] + 0.1, T_STACK[1] - 0.2))
            glow = 0.35 * (1 - q)
            pills = 1 - q
            if t > T_STACK[1]:  # Launch Hub cf-float
                b = 4 * math.sin((t - T_STACK[1]) * 2 * math.pi / 4 + phase) * smooth(prog(t, T_STACK[1], T_STACK[1] + 0.6))
                rect = (rect[0], rect[1] + b, rect[2], rect[3])
        wins.append(dict(mode=mode, rect=rect, view=view, opacity=opacity, glow=glow, face=face, pills=pills))
    return wins


def _shadow(w, h, rad):
    """Soft drop shadow alpha (L) for a window of outer size w x h (design px) with padding."""
    d = 4  # compute at 1/4 res for speed
    pad = 48
    sw, sh = int((w + 2 * pad) * SS / d) + 1, int((h + 2 * pad) * SS / d) + 1
    m = Image.new('L', (sw, sh), 0)
    ImageDraw.Draw(m).rounded_rectangle(
        [pad * SS / d, (pad + 14) * SS / d, (pad + w) * SS / d, (pad + h + 14) * SS / d],
        radius=rad * SS / d, fill=52)
    m = m.filter(ImageFilter.GaussianBlur(18 * SS / d))
    return m.resize((int((w + 2 * pad) * SS), int((h + 2 * pad) * SS)), Image.BILINEAR)


def draw_window(frame, win, t):
    mode = win['mode']
    pal = PAL[mode]
    x, y, w, h = win['rect']
    pad = 48
    ow, oh = w + 2, h + TB + 1
    ox, oy = x - 1, y - TB
    LW, LH = int((ow + 2 * pad) * SS), int((oh + 2 * pad) * SS)
    layer = Image.new('RGBA', (LW, LH), (0, 0, 0, 0))
    sh = _shadow(ow, oh, 11)
    shadow = Image.new('RGBA', sh.size, (15, 23, 42, 0))
    shadow.putalpha(sh)
    layer.alpha_composite(shadow.crop((0, 0, LW, LH)) if shadow.size != (LW, LH) else shadow)

    pen = Pen(layer, pad, pad)
    pen.rect(0, 0, ow, oh, fill=(252, 252, 250, 255), r=11)
    pen.rect(0, 0, ow, TB + 4, fill=mix(pal['bg2'], (255, 255, 255), 0.45) + (255,), r=11,
             corners=(True, True, False, False))

    # content
    content = render_world(mode, t, w, h, win['view'], win['pills'])
    if win['face'] > 0:
        content = Image.blend(content, render_face(mode, w, h, t).resize(content.size), win['face'])
    mask = Image.new('L', content.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, content.size[0] - 1, content.size[1] - 1],
                                           radius=10 * SS, fill=255, corners=(False, False, True, True))
    layer.paste(content, (int(round((pad + 1) * SS)), int(round((pad + TB) * SS))), mask)
    pen.line([(1, TB), (ow - 1, TB)], (15, 23, 42, 30), 1)

    # title bar
    for i, c in enumerate(((251, 113, 133), (251, 191, 36), (52, 211, 153))):
        pen.ellipse(14 + i * 14, TB / 2, 4.5, 4.5, fill=rgba(c, 190))
    pen.text(ow / 2, TB / 2 + 0.5, TITLE[mode], 11, pal['accent'], 'mm', bold=True, tracking=1.2)
    if mode == 'present':
        status = (16, 185, 129) if t < T_GLITCH else DANGER if t < T_DRAG2[1] else pal['accent']
        if T_GLITCH <= t < T_DRAG2[1] and int(t * 4) % 2:
            status = rgba(DANGER, 110)
        tt = t if t < T_GLITCH else (t + 0.37 * math.sin(t * 23)) if t < T_DRAG2[1] else t
        meta = f't {max(0.0, tt - 0.4):05.2f}s'
        pen.text(ow - 12, TB / 2 + 0.5, meta, 10, MUTED, 'rm')
        pen.ellipse(ow - 12 - 74, TB / 2, 3.5, 3.5, fill=status)
    else:
        pen.text(ow - 12, TB / 2 + 0.5, META[mode], 10, MUTED, 'rm', bold=True)

    # border + glow
    if win['glow'] > 0:
        pen.rect(-3, -3, ow + 6, oh + 6, outline=rgba(pal['accent'], 90 * win['glow']), width=5, r=13)
    pen.rect(0, 0, ow, oh, outline=rgba(pal['accent'], 110 + 120 * win['glow']), width=1.5, r=11)

    if win['opacity'] < 1:
        a = layer.getchannel('A').point(lambda v, o=win['opacity']: int(v * o))
        layer.putalpha(a)
    frame.paste(layer, (int(round((ox - pad) * SS)), int(round((oy - pad) * SS))), layer)


# --------------------------------------------------------------------------- overlays
_BG = {}


def background():
    if 'bg' not in _BG:
        yy, xx = np.mgrid[0:H * SS, 0:W * SS].astype(np.float32)
        r = np.sqrt(((xx / SS) - 640) ** 2 + ((yy / SS) - 252) ** 2 * 1.4) / 820
        r = np.clip(r, 0, 1)[..., None]
        c0, c1, c2 = np.array([247, 246, 242]), np.array([239, 237, 231]), np.array([230, 228, 220])
        img = np.where(r < 0.6, c0 + (c1 - c0) * (r / 0.6), c1 + (c2 - c1) * ((r - 0.6) / 0.4))
        im = Image.fromarray(img.astype(np.uint8), 'RGB')
        pen = Pen(im)
        for gx in range(0, W + 1, 40):
            pen.line([(gx, 0), (gx, H)], (30, 41, 59, 10), 1)
        for gy in range(0, H + 1, 40):
            pen.line([(0, gy), (W, gy)], (30, 41, 59, 10), 1)
        _BG['bg'] = im
    return _BG['bg']


def draw_captions(frame, t):
    pen = Pen(frame)
    for i, (a, b, eyebrow, title, sub, ecol) in enumerate(BEATS):
        al = fade(t, a, b, 0.3)
        if al <= 0:
            continue
        rise = (1 - ease_out(prog(t, a, a + 0.5))) * 8
        pen.text(640, 46, eyebrow, 11, rgba(ecol, 255 * al), 'mm', bold=True, tracking=3)
        pen.text(1236, 46, f'0{i + 1} / 04', 11, rgba(MUTED, 220 * al), 'rm', tracking=2)
        pen.rect(44, 44, 18 * al, 2, fill=rgba(ecol, 255 * al))
        if title:
            pen.text(640, 604 + rise, title, 25, rgba(INK, 255 * al), 'mm', mono=False, bold=True, tracking=4)
            sa = fade(t, a + 0.25, b, 0.3)
            pen.text(640, 642 + rise, sub, 16, rgba(MUTED, 255 * sa), 'mm', mono=False)


def draw_lockup(frame, t):
    if t < T_TITLE:
        return
    pen = Pen(frame)
    a = smooth(prog(t, T_TITLE, T_TITLE + 0.6))
    rise = (1 - ease_out(prog(t, T_TITLE, T_TITLE + 0.8))) * 14
    pen.text(640, 532 + rise, 'CHRONOFRAME', 54, rgba(INK, 255 * a), 'mm', bold=True, tracking=15)
    a2 = smooth(prog(t, T_TITLE + 0.4, T_TITLE + 1.0))
    pen.text(640, 584, 'ONE WORLD  ·  THREE MOMENTS', 13, rgba(MUTED, 255 * a2), 'mm', tracking=4)
    a3 = smooth(prog(t, T_TAGLINE, T_TAGLINE + 0.5))
    pen.text(640, 616, 'EMBRACE THE DESYNC', 15, rgba(PAL['present']['accent'], 255 * a3), 'mm',
             bold=True, tracking=5)


def cursor_state(t):
    """Returns (x, y, alpha, pressed, mode) in design px or None."""
    if t < T_CURSOR_IN or t > 13.2:
        return None
    grab = lambda r: (r[0] + r[2] / 2, r[1] - TB / 2)  # noqa: E731
    wins = {w['mode']: w for w in scene_windows(t)}
    if t < T_DRAG1[0]:
        p = ease_in_out(prog(t, T_CURSOR_IN, T_DRAG1[0] - 0.05))
        x, y = lerp_t((620, 740), grab(R_SIDE_L), p)
        return x, y, smooth(prog(t, T_CURSOR_IN, T_CURSOR_IN + 0.25)), t > T_DRAG1[0] - 0.08, 'past'
    if t < T_DRAG1[1]:
        x, y = grab(wins['past']['rect'])
        return x, y, 1.0, True, 'past'
    if t < T_DRAG2[0]:
        p = ease_in_out(prog(t, T_DRAG1[1] + 0.05, T_DRAG2[0] - 0.05))
        x, y = lerp_t(grab(R_LENS_L), grab(R_SIDE_R), p)
        return x, y, 1.0, t > T_DRAG2[0] - 0.08, 'future'
    if t < T_DRAG2[1]:
        x, y = grab(wins['future']['rect'])
        return x, y, 1.0, True, 'future'
    p = ease_in_out(prog(t, T_DRAG2[1] + 0.05, 13.2))
    x, y = lerp_t(grab(R_LENS_R), (1180, 690), p)
    return x, y, 1 - smooth(prog(t, 12.6, 13.2)), False, 'future'


def draw_cursor(frame, t):
    st = cursor_state(t)
    if not st:
        return
    x, y, a, pressed, mode = st
    if a <= 0:
        return
    pen = Pen(frame, x, y, 1.35)
    if pressed:
        pen.ellipse(0, 0, 9, 9, outline=rgba(PAL[mode]['accent'], 200 * a), width=2)
    pts = [(0, 0), (0, 17), (4, 13), (7, 20), (9.5, 19), (6.5, 12.5), (12, 12.5)]
    pen.poly([(px + 1.2, py + 1.6) for px, py in pts], fill=(15, 23, 42, int(60 * a)))
    pen.poly(pts, fill=(255, 255, 255, int(255 * a)), outline=(15, 23, 42, int(255 * a)), width=1.2)


def draw_snap_and_portal_fx(frame, t):
    layer = None
    pen = Pen(frame)
    for (t0, rect, mode) in ((T_DRAG1[1], R_LENS_L, 'past'), (T_DRAG2[1], R_LENS_R, 'future')):
        p = prog(t, t0, t0 + 0.45)
        if 0 < p < 1:
            x, y, w, h = rect
            e = ease_out(p) * 14
            pen.rect(x - 1 - e, y - TB - e, w + 2 + 2 * e, h + TB + 1 + 2 * e,
                     outline=rgba(PAL[mode]['accent'], 200 * (1 - p)), width=2, r=11 + e)
    p = prog(t, T_PORTAL + 0.05, T_PORTAL + 0.75)
    if 0 < p < 1:
        cx, cy = WX0 + (PORTAL[0] + PORTAL[2] / 2) * K, WY0 + (PORTAL[1] + PORTAL[3] / 2) * K
        r = 20 + ease_out(p) * 260
        steps = 18
        for j in range(steps):
            f = j / (steps - 1)
            pen.ellipse(cx, cy, r * (1 - 0.9 * f), r * (1 - 0.9 * f),
                        fill=rgba(mix((167, 139, 250), (255, 255, 255), f), (1 - p) ** 1.5 * (6 + 14 * f)))
    return layer


# --------------------------------------------------------------------------- post FX
def glitch_amount(t):
    a = 0.0
    if T_GLITCH <= t < T_GLITCH + 0.6:
        a = max(a, math.exp(-(t - T_GLITCH) * 6))
    for t0, amp in ((T_SPLIT[0], 0.45), (6.8, 0.25), (8.1, 0.25)):
        if t0 <= t < t0 + 0.18:
            a = max(a, amp * (1 - (t - t0) / 0.18))
    return a


def post_fx(arr, t, frame_idx):
    a = glitch_amount(t)
    if a > 0.02:
        rng = np.random.default_rng(1000 + frame_idx)
        out = arr.copy()
        dx = int(10 * a) + 1
        out[:, :, 0] = np.roll(arr[:, :, 0], dx, axis=1)
        out[:, :, 2] = np.roll(arr[:, :, 2], -dx, axis=1)
        for _ in range(int(9 * a) + 1):
            y0 = int(rng.integers(0, H - 10))
            hh = int(rng.integers(4, 34))
            out[y0:y0 + hh] = np.roll(out[y0:y0 + hh], int(rng.integers(-60, 60) * a), axis=1)
        if t - T_GLITCH < 0.08 and t >= T_GLITCH:
            out = (out * 0.6 + 255 * 0.4).astype(np.uint8)
        jx, jy = (int(rng.integers(-5, 6) * a), int(rng.integers(-3, 4) * a))
        arr = np.roll(np.roll(out, jx, axis=1), jy, axis=0)
    # intro fade from ivory
    f = smooth(prog(t, 0.0, 0.5))
    if f < 1:
        arr = (arr * f + np.array([247, 246, 242]) * (1 - f)).astype(np.uint8)
    return arr


def render_frame(i):
    """Render frame i -> HxWx3 uint8 array."""
    t = i / FPS
    frame = background().copy()
    for win in scene_windows(t):
        draw_window(frame, win, t)
    draw_snap_and_portal_fx(frame, t)
    draw_cursor(frame, t)
    draw_captions(frame, t)
    draw_lockup(frame, t)
    if SS != 1:
        frame = frame.resize((W, H), Image.LANCZOS)
    return post_fx(np.asarray(frame), t, i)
