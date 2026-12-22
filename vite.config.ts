import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({ base: './', plugins: [react(), tailwindcss(), { name: 'plain-script', enforce: 'post', transformIndexHtml: (h: string) => h.replace(/\s*<script type="module" crossorigin src="(.*?)"><\/script>/, '').replace(/ crossorigin/g, '').replace('</body>', '<script src="./app.js"></script></body>') }], build: { minify: false, cssMinify: false, assetsInlineLimit: 200000, modulePreload: false, rollupOptions: { output: { format: 'iife', entryFileNames: 'app.js', assetFileNames: 'app[extname]' } } }, worker: { format: 'iife' } })
