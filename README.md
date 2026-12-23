# Photo editor

Two pages that run as Claude artifacts. Everything happens in the browser; photos are not uploaded anywhere, except the small copies sent to Claude when an AI feature is used.

## The editor (this folder)

React, TypeScript and Vite.

- Photo: RAF developing (LibRaw), film recipes, reference looks, masks, scopes, JPG and PNG export
- Motion: one photo becomes a clip of up to 3 seconds, with depth, a walking camera and wind on plants
- Video: reels cut to the beat, planned by Claude or copied from a reference video, MP4 export; photos in the reel can move in 3D

```
npm install
npx vite build      # writes dist/, the files of the artifact
```

## Photo motion (`photo-motion/`)

The stand-alone demo that the Motion tab grew out of. Plain JavaScript, no build step for `page/`. `build/` holds the worker source and the script that shrinks the depth model.

## Licences

- `src/films.ts` comes from abpy/FujifilmCameraProfiles, CC BY-NC-SA 4.0: **non-commercial use only**
- LibRaw (LGPL-2.1), Mediabunny (MPL-2.0) and others: see `public/LICENSES.txt`
- Depth Anything V2 Small (Apache-2.0), ONNX Runtime Web (MIT): see `public/LICENSES.txt`

The tests in `tests/` expect sample photos and clips that are not in this repository.
