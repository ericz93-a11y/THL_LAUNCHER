# THL: Triangular Harmonic Launcher

ENGR 1050 final project website: a turret that detects a clap with three microphones, calculates its direction, and turns to face it.

| Page | File |
| --- | --- |
| Overview, with the scroll story | `index.html` |
| Components | `components.html` |
| Final demo, with the simulator | `demo.html` |

## Add photos and videos

Put a file in `media/` with one of these names and it replaces the grey placeholder. No code to change. Use `.mp4` for video and `.jpg` or `.png` for photos, all lowercase. Keep each video under 25 MB so GitHub accepts the upload.

| File name | What to show |
| --- | --- |
| `final-demo.mp4` | Video of the turret turning to face claps. Appears under the photo on the Final demo page |
| `demo-photo` | The clap test photo |
| `build` | The completed build, including the launcher. Shown on the Components and Final demo pages |

In each slot, a video is used before a photo with the same name. `mic-test` and `pico-test` hold crops of the clap test photo, and `servo-test` a close-up of the demo video. They can be replaced the same way.

The Python program that runs on the Pico is `code/test_aim.py`.

## Publish

1. Make a new **public** repository on GitHub and upload everything in this folder, not the folder itself. `index.html` has to be at the top level.
2. Go to **Settings**, then **Pages**. Set the source to **Deploy from a branch**, pick `main` and `/ (root)`, and save.
3. After a minute or two, open the `github.io` address it shows in a private window. Submit that address on Canvas.

## Run it on your computer

    python3 -m http.server 8000

Then open http://localhost:8000.

## How it works

`wave.js` draws the lines and the board, and has the same direction-finding method as the Pico code. `story.js` ties it to the scroll position, `sim.js` runs the simulator, and `figures.js` draws the small figures.
