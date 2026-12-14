import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  plugins: [react(), tailwind(), VitePWA({
    registerType: 'autoUpdate',
    manifest: { name: 'GLOW Operations & KPI Reporting', short_name: 'GLOW Ops', theme_color: '#143a2f', background_color: '#f6f7f2', display: 'standalone', icons: [{ src: 'icons/glow.svg', sizes: 'any', type: 'image/svg+xml' }] },
    workbox: { globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'], maximumFileSizeToCacheInBytes: 6_000_000, navigateFallbackDenylist: [/^\/api\//, /^\/healthz/] },
  })],
})
