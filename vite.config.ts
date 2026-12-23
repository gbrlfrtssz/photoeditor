import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const about = 'A photo and reel editor that needs no account, with a blue start screen. Open photos or Fujifilm RAFs, pick a film recipe such as Portra or Kodachrome, copy the look of a reference photo, then fine-tune with sliders, curves and masks. Motion makes a still photo move for up to 3 seconds. Video cuts photos and clips to a beat, with captions from speech, sound effects and MP4 export.'
const open = (h: string) => h.replace(/<title>.*?<\/title>/, '<title>Photo and reel editor</title>').replace(/(<meta name="claude:search" content=").*?"/, `$1${about}"`).replace(/<script type="application\/json" id="claude-artifacts-manifest">.*?<\/script>/, '')

export default defineConfig(({ mode }) => ({ base: './', plugins: [react(), tailwindcss(), { name: 'plain-script', enforce: 'post', transformIndexHtml: (h: string) => (mode === 'public' ? open(h) : h).replace(/\s*<script type="module" crossorigin src="(.*?)"><\/script>/, '').replace(/ crossorigin/g, '').replace('</body>', '<script src="./app.js"></script></body>') }], build: { minify: false, cssMinify: false, assetsInlineLimit: 200000, modulePreload: false, rollupOptions: { output: { format: 'iife', entryFileNames: 'app.js', assetFileNames: 'app[extname]' } } }, worker: { format: 'iife' } }))
