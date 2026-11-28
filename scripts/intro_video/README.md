# Intro story video generator

Generates `public/media/intro_story.mp4` (18 s, 1280×720, 30 fps, H.264 + AAC, ~1.6 MB), which
`src/components/StoryIntroModal.tsx` auto-plays on the Launch Hub.

All of it comes from code: Pillow draws the frames, numpy synthesizes the music and sound effects,
and the macOS `say` command reads the voiceover.

```bash
python3 -m venv .venv-video
.venv-video/bin/pip install -r scripts/intro_video/requirements.txt

.venv-video/bin/python scripts/intro_video/make_intro_video.py              # final render (~15 s)
.venv-video/bin/python scripts/intro_video/make_intro_video.py --preview    # fast draft
.venv-video/bin/python scripts/intro_video/make_intro_video.py --stills 2,7,11.8,17   # PNG stills
.venv-video/bin/python scripts/intro_video/make_intro_video.py --voice Daniel           # other say voice
.venv-video/bin/python scripts/intro_video/make_intro_video.py --vo-dir my_vo/          # recorded vo1..vo4
.venv-video/bin/python scripts/intro_video/make_intro_video.py --no-vo                  # music + SFX only
```

| File | Contents |
| --- | --- |
| `scene.py` | Story timeline (`T_*` constants), captions (`BEATS`), level layout, palettes, frame renderer |
| `audio.py` | Voiceover lines and time slots (`VO_LINES`), synthesized score and SFX, ducking and mix |
| `make_intro_video.py` | Command-line interface; renders frames in parallel and pipes them to ffmpeg |

## Storyboard

| Time | Beat | Picture |
| --- | --- | --- |
| 0:00–0:04 | ONE WORLD. SYNCHRONIZED. | A single PRESENT window. Echo walks toward an intact bridge; the clock ticks. |
| 0:04–0:09 | THREE FRACTURED MOMENTS. | Glitch. The bridge crumbles, the lasers fall out of phase, and PAST and FUTURE windows split off. |
| 0:09–0:14 | DRAG WINDOWS. STITCH REALITY. | The cursor drags PAST over the pit (bridge restored) and FUTURE over the laser (lasers synced). Echo crosses. |
| 0:14–0:18 | CHRONOFRAME | Echo enters the SYNC CORE. The windows turn into Launch Hub cards. Title appears, then "Embrace the desync". |

To change timing, edit the `T_*` constants in `scene.py`. Echo's motion (`echo_state`), the windows
(`scene_windows`) and the sound effects in `audio.py` all read from them.
