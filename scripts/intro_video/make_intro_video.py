#!/usr/bin/env python3
"""Generate the CHRONOFRAME 18-second intro story video.

Output: public/media/intro_story.mp4 (1280x720, 30 fps, H.264 + AAC), which
src/components/StoryIntroModal.tsx auto-plays on the Launch Hub.

Setup (once):
    python3 -m venv .venv-video
    .venv-video/bin/pip install -r scripts/intro_video/requirements.txt

Usage:
    .venv-video/bin/python scripts/intro_video/make_intro_video.py             # final render
    .venv-video/bin/python scripts/intro_video/make_intro_video.py --preview   # fast draft
    .venv-video/bin/python scripts/intro_video/make_intro_video.py --stills 2,6.5,10.2,13,16.8
    .venv-video/bin/python scripts/intro_video/make_intro_video.py --voice Daniel --rate 170
    .venv-video/bin/python scripts/intro_video/make_intro_video.py --vo-dir my_vo/   # vo1..vo4.wav
"""
import argparse
import os
import subprocess
import sys
import tempfile
import time
from multiprocessing import Pool

import imageio_ffmpeg
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import audio  # noqa: E402
import scene  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DEFAULT_OUT = os.path.join(ROOT, 'public', 'media', 'intro_story.mp4')


def _init(ss):
    scene.configure(ss)


def _render(i):
    return scene.render_frame(i).tobytes()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('-o', '--out', default=DEFAULT_OUT)
    ap.add_argument('--ss', type=int, default=2, help='supersampling factor (1 = fast, 2 = smooth)')
    ap.add_argument('--preview', action='store_true', help='ss=1 and fast encode')
    ap.add_argument('--stills', help='comma-separated times (s): save PNG stills instead of a video')
    ap.add_argument('--stills-dir', default=os.path.join(ROOT, 'scripts', 'intro_video', 'stills'))
    ap.add_argument('--voice', default='Samantha', help='macOS `say` voice (see `say -v ?`)')
    ap.add_argument('--rate', type=int, default=178, help='speech rate, words per minute')
    ap.add_argument('--vo-dir', help='folder with recorded vo1..vo4 (wav/mp3/m4a/aiff) to use instead of say')
    ap.add_argument('--no-vo', action='store_true', help='music and SFX only')
    ap.add_argument('--workers', type=int, default=max(1, (os.cpu_count() or 2) - 1))
    args = ap.parse_args()

    ss = 1 if args.preview else args.ss
    scene.configure(ss)

    if args.stills:
        os.makedirs(args.stills_dir, exist_ok=True)
        for ts in args.stills.split(','):
            t = float(ts)
            img = Image.fromarray(scene.render_frame(int(round(t * scene.FPS))))
            p = os.path.join(args.stills_dir, f'still_{t:05.2f}.png')
            img.save(p)
            print('wrote', p)
        return

    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    tmp = tempfile.mkdtemp(prefix='chronoframe_intro_')
    wav = os.path.join(tmp, 'mix.wav')

    t0 = time.time()
    print('Building audio ...')
    audio.build_mix(wav, ffmpeg, voice=args.voice, rate=args.rate, vo_dir=args.vo_dir, with_vo=not args.no_vo)
    print(f'  audio done in {time.time() - t0:.1f}s')

    n = int(round(scene.DURATION * scene.FPS))
    cmd = [ffmpeg, '-y', '-loglevel', 'error',
           '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{scene.W}x{scene.H}', '-r', str(scene.FPS), '-i', '-',
           '-i', wav,
           '-c:v', 'libx264', '-preset', 'veryfast' if args.preview else 'slow',
           '-crf', '26' if args.preview else '20', '-pix_fmt', 'yuv420p', '-tune', 'animation',
           '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-shortest', args.out]
    enc = subprocess.Popen(cmd, stdin=subprocess.PIPE)

    print(f'Rendering {n} frames at {ss}x supersampling with {args.workers} workers ...')
    t1 = time.time()
    with Pool(args.workers, initializer=_init, initargs=(ss,)) as pool:
        for k, buf in enumerate(pool.imap(_render, range(n), chunksize=4)):
            enc.stdin.write(buf)
            if k % 60 == 0:
                print(f'  frame {k:4d}/{n}  ({time.time() - t1:.0f}s)')
    enc.stdin.close()
    if enc.wait() != 0:
        sys.exit('ffmpeg failed')
    size = os.path.getsize(args.out) / 1e6
    print(f'Done: {args.out}  ({size:.2f} MB, {time.time() - t0:.0f}s total)')


if __name__ == '__main__':
    main()
