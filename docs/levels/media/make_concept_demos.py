"""Concept-mockup demo videos for CHRONOFRAME levels 2-4 (scripted, not engine footage)."""
import math
import os
import sys

import imageio.v2 as imageio
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1]
W, H = 960, 540          # design units
S = 4 / 3                # render scale -> 1280x720
FPS = 30
PX, PY = 120, 80         # PRESENT content origin = world origin (desktop coords)
PW, PH = 720, 380

SANS = '/System/Library/Fonts/SFNS.ttf'
MONO = '/System/Library/Fonts/SFNSMono.ttf'


def font(sz, mono=False, bold=False):
    f = ImageFont.truetype(MONO if mono else SANS, int(sz * S))
    if bold:
        try:
            f.set_variation_by_name('Bold')
        except Exception:
            pass
    return f


INK = (30, 41, 59)
MUTED = (100, 116, 139)
DANGER = (225, 29, 72)
PAL = {
    'present': dict(bg=(231, 239, 239), grid=(15, 118, 110, 22), fill=(203, 217, 216),
                    stroke=(15, 118, 110), accent=(13, 148, 136), laser=(225, 29, 72)),
    'past': dict(bg=(247, 235, 216), grid=(180, 83, 9, 22), fill=(232, 210, 176),
                 stroke=(217, 119, 6), accent=(217, 119, 6), laser=(217, 119, 6)),
    'future': dict(bg=(237, 232, 247), grid=(109, 40, 217, 22), fill=(216, 206, 240),
                   stroke=(109, 40, 217), accent=(124, 58, 237), laser=(147, 51, 234)),
}
NAMES = {'present': 'PRESENT.exe', 'past': 'PAST.exe', 'future': 'FUTURE.exe'}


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
        self.d.ellipse([self.p(cx - rx, cy - ry), self.p(cx + rx, cy + ry)], fill=fill, outline=outline,
                       width=max(1, int(width * S)))

    def text(self, x, y, s, f, fill, anchor='la'):
        self.d.text(self.p(x, y), s, font=f, fill=fill, anchor=anchor)


def ease(p):
    return p * p * (3 - 2 * p)


def path(t, keys):
    """keys: [(t, x, y[, 'lin'])]; smoothstep between keys unless the target key says 'lin'."""
    if t <= keys[0][0]:
        return keys[0][1], keys[0][2]
    for a, b in zip(keys, keys[1:]):
        if t <= b[0]:
            p = (t - a[0]) / max(1e-9, b[0] - a[0])
            if len(b) < 4:
                p = ease(p)
            return a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p
    return keys[-1][1], keys[-1][2]


def arc(t, t0, t1, x0, x1, y0, h):
    p = (t - t0) / (t1 - t0)
    return x0 + (x1 - x0) * p, y0 - 4 * h * p * (1 - p)


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


# ---------- shared world pieces (drawn in world coords) ----------

def draw_grid(pen, pal, x0, y0, w, h):
    for gx in range(int(x0 // 40) * 40, int(x0 + w) + 40, 40):
        pen.line([(gx, y0), (gx, y0 + h)], pal['grid'], 1)
    for gy in range(int(y0 // 40) * 40, int(y0 + h) + 40, 40):
        pen.line([(x0, gy), (x0 + w, gy)], pal['grid'], 1)


def ground(pen, pal, x, w, y=300, h=80):
    pen.rect(x, y, w, h, fill=pal['fill'])
    pen.line([(x, y), (x + w, y)], pal['stroke'], 3)


def spikes(pen, x, w, y=360, h=20):
    n = max(1, int(w // 20))
    sw = w / n
    for i in range(n):
        pen.poly([(x + i * sw, y + h), (x + i * sw + sw / 2, y), (x + (i + 1) * sw, y + h)], (100, 116, 139))


def portal(pen, pal, x=650, y=222):
    pen.rect(x, y, 36, 78, fill=pal['accent'] + (40,), outline=pal['accent'], width=2, r=8)
    pen.rect(x + 8, y + 10, 20, 58, outline=pal['accent'] + (140,), width=1, r=5)


def draw_echo(pen, x, y, alpha=255):
    pen.rect(x, y, 26, 40, fill=INK + (alpha,), r=6)
    pen.rect(x + 5, y + 9, 16, 8, fill=(94, 234, 212, alpha), r=3)


def cursor(pen, x, y):
    pts = [(0, 0), (0, 17), (4.5, 13), (7.5, 20), (10, 19), (7, 12.5), (12.5, 12.5)]
    pen.poly([(x + a, y + b) for a, b in pts], (15, 23, 42), outline=(255, 255, 255))


# ---------- frame composition ----------

def desktop_bg():
    img = Image.new('RGB', (int(W * S), int(H * S)), (239, 237, 231))
    d = ImageDraw.Draw(img, 'RGBA')
    cx, cy = W * S / 2, H * S * 0.35
    for i in range(40, 0, -1):
        r = i / 40 * W * S * 0.75
        c = 247 - int((i / 40) * 12)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(c, c - 1, c - 6, 255))
    return img


BG = None


def window(canvas, mode, rect, draw_world, local_t, title_extra='', dark=None):
    wx, wy, ww, wh = rect
    pal = PAL[mode]
    pen = Pen(canvas)
    pen.rect(wx - 1 + 4, wy - 25 + 8, ww + 2, wh + 26, fill=(15, 23, 42, 28), r=10)   # shadow
    layer = Image.new('RGB', (int(ww * S), int(wh * S)), pal['bg'])
    lp = Pen(layer, PX - wx, PY - wy)
    draw_grid(lp, pal, wx - PX, wy - PY, ww, wh)
    draw_world(lp, pal, local_t)
    if dark is not None:
        dp = Pen(layer)
        dp.rect(0, 0, ww, wh, fill=(100, 116, 139, 175))
        label, prog = dark
        dp.text(ww / 2, wh / 2 - 12, label, font(14, bold=True), (255, 255, 255), 'mm')
        if prog is not None:
            dp.rect(ww / 2 - 90, wh / 2 + 6, 180, 6, fill=(255, 255, 255, 90), r=3)
            dp.rect(ww / 2 - 90, wh / 2 + 6, 180 * prog, 6, fill=(255, 255, 255, 230), r=3)
    canvas.paste(layer, (int(wx * S), int(wy * S)))
    pen.rect(wx - 1, wy - 25, ww + 2, 25, fill=(255, 255, 255, 240), r=8)
    pen.rect(wx - 1, wy - 12, ww + 2, 12, fill=(255, 255, 255, 240))
    pen.rect(wx - 1, wy - 25, ww + 2, wh + 26, outline=pal['accent'], width=2, r=8)
    for i, c in enumerate([(203, 213, 225)] * 3):
        pen.ellipse(wx + 12 + i * 12, wy - 12.5, 3.5, 3.5, fill=c)
    pen.text(wx + 52, wy - 12.5, NAMES[mode], font(12, bold=True), pal['accent'], 'lm')
    pen.text(wx + ww - 10, wy - 12.5, title_extra, font(11, mono=True), pal['accent'], 'rm')


def caption(canvas, text):
    pen = Pen(canvas)
    f = font(16)
    tw = pen.d.textlength(text, font=f) / S
    pen.rect(W / 2 - tw / 2 - 16, 474, tw + 32, 34, fill=(255, 255, 255, 215), outline=(15, 23, 42, 25), r=17)
    pen.text(W / 2, 491, text, f, INK, 'mm')


def title(canvas, name):
    pen = Pen(canvas)
    pen.text(W / 2, 22, name, font(15, bold=True), INK, 'mm')
    pen.text(W / 2, 40, 'concept mockup · not engine footage', font(10), MUTED, 'mm')


def synced(canvas, label, a):
    if a <= 0:
        return
    pen = Pen(canvas)
    f = font(22, bold=True)
    tw = pen.d.textlength(label, font=f) / S
    al = int(255 * min(1, a))
    pen.rect(480 - tw / 2 - 24, 250, tw + 48, 46, fill=PAL['present']['accent'] + (al,), r=23)
    pen.text(480, 273, label, f, (255, 255, 255, al), 'mm')


def captions_at(t, caps):
    cur = caps[0][1]
    for t0, s in caps:
        if t >= t0:
            cur = s
    return cur


def render(name, duration, frame_fn):
    global BG
    if BG is None:
        BG = desktop_bg()
    frames = []
    n = int(duration * FPS)
    for i in range(n):
        t = i / FPS
        canvas = BG.copy()
        frame_fn(canvas, t)
        frames.append(canvas.convert('RGB'))
    mp4 = os.path.join(OUT, f'{name}.mp4')
    w = imageio.get_writer(mp4, fps=FPS, codec='libx264', quality=8, macro_block_size=16)
    for fr in frames:
        w.append_data(__import__('numpy').asarray(fr))
    w.close()
    gif_frames = [fr.resize((640, 360), Image.LANCZOS).quantize(colors=128, method=Image.Quantize.MEDIANCUT)
                  for fr in frames[::2]]
    gif = os.path.join(OUT, f'{name}.gif')
    gif_frames[0].save(gif, save_all=True, append_images=gif_frames[1:], duration=int(2000 / FPS),
                       loop=0, optimize=True)
    print(name, n, 'frames', os.path.getsize(mp4) // 1024, 'KB mp4', os.path.getsize(gif) // 1024, 'KB gif')


# ================= LEVEL 2: MISSED RIDE =================
K2P, K2F = -3.0, 2.0


def ride_x(tl):
    return 165 if tl < 0.5 else min(165 + 70 * (tl - 0.5), 430)


def world2(pen, pal, tl):
    ground(pen, pal, 0, 160)
    ground(pen, pal, 520, 200)
    spikes(pen, 160, 360)
    portal(pen, pal)
    rx = ride_x(tl)
    pen.rect(rx, 300, 90, 14, fill=pal['accent'] + (210,), outline=pal['stroke'], width=2, r=4)
    for k in range(3):
        cx = rx + 25 + k * 20
        pen.line([(cx - 4, 303), (cx + 2, 307), (cx - 4, 311)], (255, 255, 255, 200), 2)


def echo2(t):
    if t < 0.8:
        return 60, 260, 255
    if t < 1.35:
        return min(132, 60 + 145 * (t - 0.8)), 260, 255
    if t < 2.6:
        return 132, 260, 255
    if t < 3.1:
        x, y = arc(t, 2.6, 3.1, 132, 185, 260, 50)
        return x, y, 255
    if t < 3.5:
        return 185, 260, 255
    if t < 7.29:
        return 185 + 70 * (t - 3.5), 260, 255
    if t < 7.75:
        x, y = arc(t, 7.29, 7.75, 450.3, 545, 260, 45)
        return x, y, 255
    x = min(655, 545 + 145 * (t - 7.75))
    a = 255 if t < 8.55 else int(255 * max(0, 1 - (t - 8.55) / 0.3))
    return x, 260, a


PAST2 = [(0, 10, 270), (1.2, 10, 270), (2.4, 220, 210), (3.5, 220, 210), (7.29, 485, 210, 'lin')]
CUR2 = [(0, 330, 530), (1.2, 140, 258), (2.4, 350, 198), (3.5, 350, 198), (7.29, 615, 198, 'lin'), (8.2, 780, 520)]
CAP2 = [(0, 'The ride leaves the moment you spawn.'),
        (1.3, 'Drag PAST (−3.0s) over the dock: the ride is still there.'),
        (2.6, 'Jump onto its past self.'),
        (3.5, 'Drag PAST along. Echo rides the past.'),
        (7.3, 'Hop off and sync.')]


def frame2(canvas, t):
    title(canvas, 'LEVEL 02 · MISSED RIDE')
    window(canvas, 'present', (PX, PY, PW, PH), world2, t, '0.0s')
    window(canvas, 'future', (690, 40, 220, 120), world2, t + K2F, '+2.0s')
    wx, wy = path(t, PAST2)
    window(canvas, 'past', (wx, wy, 260, 260), world2, t + K2P, '−3.0s')
    x, y, a = echo2(t)
    if a > 0:
        draw_echo(Pen(canvas, PX, PY), x, y, a)
    caption(canvas, captions_at(t, CAP2))
    synced(canvas, 'LEVEL 02 SYNCED', (t - 8.7) / 0.3)
    if t < 8.4:
        cursor(Pen(canvas), *path(t, CUR2))


# ================= LEVEL 3: QUANTUM STRIKE (sensor -> forecast -> memory run) =================
K3F = 5.0
T0 = 0.78                 # Echo trips the sensor (right edge reaches x=150)
S0 = T0 + 7.0             # missiles start, left gate opens, FUTURE goes dark
EXIT_CLOSE = T0 + 13.0    # exit gate closes
REAL = {'t': 0.0}         # real time, for causality + time-locked gates
SKIMMERS = [('low', S0 + 0.5), ('high', S0 + 3.4)]
STRIKES = [(420, S0 + 1.5), (470, S0 + 2.0), (510, S0 + 2.5), (440, S0 + 3.0)]
GREEN = (34, 197, 94)


def skimmer_x(tl, launch):
    return 585 - 320 * (tl - launch)


def gate(pen, x, closed):
    h = 80 if closed else 14
    pen.rect(x, 220, 16, h, fill=(71, 85, 105), r=2)
    if closed:
        for yy in range(228, 300, 12):
            pen.line([(x + 2, yy), (x + 14, yy + 6)], (148, 163, 184), 2)
    pen.rect(x + 3, 206, 10, 8, fill=(250, 204, 21), r=1)              # padlock = time-locked
    pen.d.arc([pen.p(x + 4.5, 200), pen.p(x + 11.5, 210)], 180, 360, fill=(250, 204, 21), width=int(2 * S))


def world3(pen, pal, tl):
    rt = REAL['t']
    tripped = rt >= T0
    ground(pen, pal, 0, 720)
    portal(pen, pal)
    # sensor (state follows real time: it's the cause)
    col = DANGER if tripped else GREEN
    pen.rect(142, 52, 16, 10, fill=(71, 85, 105), r=2)
    for y in range(64, 300, 12):
        pen.line([(150, y), (150, min(300, y + 6))], col + (220,), 2)
    if tripped and rt < T0 + 1.6:
        pen.text(150, 40, 'DETECTED', font(10, bold=True), DANGER, 'mm')
    # time-locked gates: windows don't shift them
    gate(pen, 190, not (rt >= S0))
    gate(pen, 590, not (T0 <= rt < EXIT_CLOSE))
    if not tripped:
        return                      # causality: no sequence until the sensor is tripped
    for kind, launch in SKIMMERS:
        if launch <= tl < launch + 1.2:
            x = skimmer_x(tl, launch)
            y = 282 if kind == 'low' else 222
            pen.line([(x + 26, y + 6), (x + 70, y + 6)], DANGER + (80,), 3)
            pen.rect(x, y, 26, 12, fill=DANGER, r=6)
            pen.ellipse(x + 4, y + 6, 2.5, 2.5, fill=(255, 255, 255))
    for x, T in STRIKES:
        if T - 0.25 <= tl < T:
            p = (T - tl) / 0.25
            y = 300 - 260 * p
            pen.line([(x, y - 40), (x, y)], DANGER + (90,), 3)
            pen.rect(x - 4, y - 18, 8, 18, fill=DANGER, r=4)
        elif T <= tl < T + 0.35:
            p = (tl - T) / 0.35
            r = 14 + 26 * math.sqrt(p)
            pen.ellipse(x, 292, r, r * 0.9, fill=DANGER + (int(200 * (1 - p)) + 40,))
            pen.ellipse(x, 292, r + 6, r * 0.9 + 6, outline=DANGER + (160,), width=2)
        elif T + 0.35 <= tl < T + 1.6:
            p = (tl - T - 0.35) / 1.25
            pen.ellipse(x, 302, 34, 6, fill=INK + (int(110 * (1 - p)),))


def echo3(t):
    y = 260
    if t < 0.3:
        x = 55
    elif t < S0:
        x = min(160, 55 + 145 * (t - 0.3))
    elif t < S0 + 3.5:
        x = min(350, 160 + 145 * (t - S0))
        if S0 + 1.0 <= t < S0 + 1.56:
            y = 260 - 4 * 53 * ((t - S0 - 1.0) / 0.56) * (1 - (t - S0 - 1.0) / 0.56)
    else:
        x = min(655, 350 + 145 * (t - S0 - 3.5))
    a = 255 if t < S0 + 5.7 else int(255 * max(0, 1 - (t - S0 - 5.7) / 0.3))
    return x, y, a


FUT3 = [(0, 560, 300), (1.2, 560, 300), (2.5, 330, 160)]
CUR3 = [(0, 700, 530), (1.2, 760, 288), (2.5, 530, 148), (3.3, 800, 525)]
CAP3 = [(0, 'A sensor guards the start. Tripping it arms a random missile sequence.'),
        (T0, 'Detected! Drag FUTURE (+5s) over the field to preview what’s coming.'),
        (2.6, 'Memorise it: low missile, barrage, high missile. Random every retry.'),
        (S0, 'Signal lost. The gate opens: cross from memory.'),
        (S0 + 1.45, 'Jumped the low one. Wait out the barrage…'),
        (S0 + 3.5, '…stay grounded under the high one, and go!')]


def frame3(canvas, t):
    REAL['t'] = t
    title(canvas, 'LEVEL 03 · QUANTUM STRIKE')
    window(canvas, 'present', (PX, PY, PW, PH), world3, t, '0.0s')
    fx, fy = path(t, FUT3)
    if t < T0:
        extra, dark, lt = '+5.0s', None, t + K3F
    elif t < S0:
        extra, dark, lt = f'+5.0s · {S0 - t:.1f}s', None, t + K3F
    else:
        extra, dark, lt = 'signal lost', ('SIGNAL LOST', None), t      # dark = no effect
    if t < S0 + 0.7:                                                    # then the window disappears
        window(canvas, 'future', (fx, fy, 400, 300), world3, lt, extra, dark)
    x, y, a = echo3(t)
    if a > 0:
        draw_echo(Pen(canvas, PX, PY), x, y, a)
    caption(canvas, captions_at(t, CAP3))
    synced(canvas, 'LEVEL 03 SYNCED', (t - (S0 + 5.75)) / 0.3)
    if t < 3.4:
        cursor(Pen(canvas), *path(t, CUR3))


# ================= LEVEL 4: TIMELINE SANDWICH =================
K4P, K4F = -2.5, 2.5
LASERS = [('A', 200, 0.0), ('B', 340, 2.5), ('C', 480, 5.0)]
L4_OFF, L4_PERIOD = 2.5, 10.0
T4 = 6.5   # video t -> world t offset


def world4(pen, pal, tl):
    ground(pen, pal, 0, 720)
    portal(pen, pal)
    for name, x, start in LASERS:
        c = (tl - start) % L4_PERIOD
        pen.rect(x - 11, 40, 22, 14, fill=(71, 85, 105), r=3)
        pen.text(x, 28, name, font(12, bold=True), pal['stroke'], 'mm')
        if c >= L4_OFF:                     # firing
            pen.line([(x, 54), (x, 300)], pal['laser'] + (70,), 12)
            pen.line([(x, 54), (x, 300)], pal['laser'] + (230,), 3)
        elif c > L4_OFF - 1.0:              # warning, still safe
            for y in range(56, 300, 14):
                pen.line([(x, y), (x, min(300, y + 7))], pal['laser'] + (200,), 2)
        else:
            pen.ellipse(x, 58, 3, 3, fill=pal['laser'] + (160,))


def echo4(t):
    x = 160 if t < 6.0 else min(655, 160 + 145 * (t - 6.0))
    a = 255 if t < 9.45 else int(255 * max(0, 1 - (t - 9.45) / 0.3))
    return x, 260, a


PAST4 = [(0, 10, 220), (1.5, 10, 220), (2.5, 230, 100)]
FUT4 = [(0, 750, 160), (2.9, 750, 160), (3.7, 520, 100)]
CUR4 = [(0, 480, 530), (1.5, 110, 208), (2.5, 330, 88), (2.9, 850, 148), (3.7, 620, 88), (4.5, 790, 525)]
CAP4 = [(0, 'In PRESENT, lasers A, B and C are never off together.'),
        (1.5, 'PAST (−2.5s) over laser A…'),
        (2.7, '…FUTURE (+2.5s) over laser C. B stays in PRESENT.'),
        (3.8, 'A shifts later, C shifts earlier: all three line up.'),
        (6.0, 'All off for 2.5s. Run!')]


def frame4(canvas, t):
    title(canvas, 'LEVEL 04 · TIMELINE SANDWICH')
    window(canvas, 'present', (PX, PY, PW, PH), world4, t + T4, '0.0s')
    window(canvas, 'past', (*path(t, PAST4), 200, 300), world4, t + T4 + K4P, '−2.5s')
    window(canvas, 'future', (*path(t, FUT4), 200, 300), world4, t + T4 + K4F, '+2.5s')
    x, y, a = echo4(t)
    if a > 0:
        draw_echo(Pen(canvas, PX, PY), x, y, a)
    caption(canvas, captions_at(t, CAP4))
    synced(canvas, 'LEVEL 04 SYNCED', (t - 9.6) / 0.3)
    if t < 4.6:
        cursor(Pen(canvas), *path(t, CUR4))


if __name__ == '__main__':
    which = sys.argv[2:] or ['2', '3', '4']
    if '2' in which:
        render('level2_concept', 10.0, frame2)
    if '3' in which:
        render('level3_concept', 15.0, frame3)
    if '4' in which:
        render('level4_concept', 11.0, frame4)
