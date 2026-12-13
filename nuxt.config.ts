// Tauri butuh SPA statis (tanpa SSR). API berjalan di Nitro (port yang sama).
export default defineNuxtConfig({
  experimental: { appManifest: false },
  compatibilityDate: '2024-11-01',
  ssr: false,
  modules: ['@nuxtjs/tailwindcss'],
  // Modul internal (types, story-architect-state, api/*) sengaja TIDAK
  // berada di composables/ agar tidak terdaftar sebagai auto-import dan
  // tidak menimbulkan warning duplikat. Jangan kembalikan `imports.dirs`
  // dengan format lama — format itu invalid di Nuxt 3.21.
  css: ['~/assets/css/main.css'],
  devtools: { enabled: false },
  devServer: {
    host: String((globalThis as any).process?.env?.YUME_HOST || '127.0.0.1'),
    port: 3000,
  },
  vite: {
    clearScreen: false,
    envPrefix: ['VITE_', 'TAURI_'],
    server: { strictPort: true },
  },
  app: {
    head: {
      title: 'Yume SillyTavern',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      ],
    },
  },
})
