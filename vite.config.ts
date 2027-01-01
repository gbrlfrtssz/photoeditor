import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const about = 'Afterframe is a photo, video and reel editor that needs no account, with a blue start screen. Open photos, HEICs or camera RAWs, crop and straighten, paint things out, pick a film recipe such as Portra or Kodachrome, copy the look of a reference photo, then fine-tune with sliders, colour harmony wheels, curves and masks. Video edits the look of one clip with the same looks and controls, before and after, and MP4 export, or cuts photos and clips to a beat, with captions from speech and sound effects.'
const open = (h: string) => h.replace(/(<meta name="claude:search" content=").*?"/, `$1${about}"`).replace(/<script type="application\/json" id="claude-artifacts-manifest">.*?<\/script>/, '')

export default defineConfig(({ mode }) => ({ base: './', plugins: [react(), tailwindcss(), { name: 'plain-script', enforce: 'post', transformIndexHtml: (h: string) => (mode === 'public' ? open(h) : h).replace(/\s*<script type="module" crossorigin src="(.*?)"><\/script>/, '').replace(/ crossorigin/g, '').replace('</body>', '<script src="./app.js"></script></body>') }], build: { minify: false, cssMinify: false, assetsInlineLimit: 200000, modulePreload: false, rollupOptions: { output: { format: 'iife', entryFileNames: 'app.js', assetFileNames: 'app[extname]' } } }, worker: { format: 'iife' } }))
