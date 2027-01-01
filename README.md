# Afterframe

Two pages that run as Claude artifacts. Everything happens in the browser; photos are not uploaded anywhere, except the small copies sent to Claude when an AI feature is used.

## The editor (this folder)

React, TypeScript and Vite. The public version: https://gbrlfrtssz.github.io/photoeditor/

- Layout: photos on the left, the picture in the middle, its tools below (looks, references and a lens ring in place of sliders), details on the right. One red frame follows the last choice, with two fading ones behind it: the afterframe, also the logo
- Photo: RAW developing for Fujifilm and other cameras (LibRaw), HEIC (libheif), film recipes, reference looks, scopes, JPG and PNG export
- Several photos at once (up to 40): each keeps its own edit, references and undo steps; one look can be copied to all or to a selection; all export in one ZIP
- On an iPhone or iPad an export opens a screen with **Save to gallery**, which uses the phone's share menu; several photos go together, without a ZIP. If the menu is blocked, the photo can be held to save it
- Video opens with two choices, **Edit a video** and **Cut a reel**
- Edit a video: the look of one clip, with the same looks, light, colour, curves, glow and grain as Photo, live playback, before and after, scopes, and MP4 export at the clip's own size with its sound. No cutting: that is the reel's job. `src/grade/gpu.ts` draws the edit with WebGL 2 from the colour table of the photo engine, and `tests/grade.html` compares the two
- Reel: a style sheet from 1 to 5 recordings of reels you like, a storyboard to approve, cuts on the beat, captions from speech (Whisper base, on the device), pauses cut out, sound effects, changes asked for in words, MP4 export
- Glow (Effects panel, or Finish): diffusion, bloom and halation, each with its own settings; on the whole photo, only in masks, or kept out of a mask. The light is measured and spread apart from the photo (`src/scatter.ts`)
- Harmony: six colour wheels (monochromatic, analogous, complementary, split complementary, triad, square) for photos and clips. Colours move towards the lines of the wheel and brightness stays. The maths is `src/harmony.ts`, the tab `src/HarmonyBar.tsx`; it runs at the end of `toneColour`, so looks and .cube files have it too
- Masks: click an object to select it, a brush that selects whole objects, lasso, gradients and ranges; editable outline points; masks stack as layers
  - Under the photo, the chosen mask has Paint, Erase, brush size, Clear and Delete, so a phone needs no side panel
- Crop: shapes for posts and reels, straighten, turn, mirror and perspective. All of it, with the lens correction, is one map in `src/geo.ts`, used by the preview and by every export
- Remove: paint over something and MI-GAN fills it in (`src/erase.ts`). The patch goes on the photo before any edit, once for the RAW and once for the camera's JPEG
- Lens: the correction Fujifilm cameras write into a RAF, the Lensfun list (`public/lenses.js`, made by `scripts/lenses.py`), or values set by hand (`src/lens.ts`)
- Looks of one's own, and any look as a .cube LUT for video editors. Claude does not save .cube files, so there it comes in a ZIP
- The photos and edits are kept in the browser (IndexedDB, `src/store.ts`) and offered again on the start screen. Reels are not
- References: several uploads at once; Unsplash in the browser, plus Flickr, Wikimedia Commons and museums through Openverse in the installed app
- Motion: one photo becomes a clip of up to 3 seconds, with depth, a painted-in background, a walking camera and wind on plants
- Video: reels cut to the beat, planned by Claude or copied from a reference video, MP4 export; photos in the reel can move in 3D

```
npm install
npx vite build      # writes dist/, the files of the artifact
```

The version on the start screen is `VERSION` in `src/chrome.tsx`.

### AI models in the page

They run on the viewer's computer, single-threaded WebAssembly, and load on first use. `src/ai/net.ts` starts them all in one worker.

| Model | Used for | Files |
| --- | --- | --- |
| Depth Anything V2 Small | Motion: how far away things are | `public/motion/model1.js`, `model2.js` |
| MI-GAN | Remove, and Motion: what is behind near things | `public/ai/fill.js` |
| MobileSAM | Masks: selecting objects | `public/ai/see.js`, `cut.js` |

`ai-models/caption_model.py` and `ai-models/pack_captions.py` make the caption model; its worker is `photo-motion/build/hear-worker.js`. `npx vite build --mode reels --outDir dist-reels` builds the reel workspace on its own.

`scripts/pages.sh` builds the public version, without Claude, and puts it on the `gh-pages` branch for GitHub Pages.

`ai-models/convert.py` turns the original PyTorch weights into ONNX and `ai-models/compress_weights.py` stores the weights in 8 bits while the maths stays in full precision. `photo-motion/build/nets-worker.js` is the worker source (bundled with esbuild into `public/ai/worker.js`).

## Photo motion (`photo-motion/`)

The stand-alone demo that the Motion tab grew out of. Plain JavaScript, no build step for `page/`. `build/` holds the worker source and the script that shrinks the depth model.

## Licences

- `src/films.ts` comes from abpy/FujifilmCameraProfiles, CC BY-NC-SA 4.0: **non-commercial use only**
- `public/lenses.js` comes from the Lensfun database, CC BY-SA 3.0
- LibRaw (LGPL-2.1), libheif (LGPL-3.0), Mediabunny (MPL-2.0) and others: see `public/LICENSES.txt`
- Depth Anything V2 Small and MobileSAM (Apache-2.0), MI-GAN and ONNX Runtime Web (MIT): see `public/LICENSES.txt`

The tests in `tests/` expect sample photos and clips that are not in this repository.
