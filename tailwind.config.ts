// Tailwind config (tanpa impor tipe agar kompatibel lintas versi)
export default {
  // WAJIB diisi: tanpa content, utility class (mis. grid-cols-*) tidak pernah digenerate
  content: [
    './components/**/*.{vue,js,ts}',
    './layouts/**/*.{vue,js,ts}',
    './pages/**/*.{vue,js,ts}',
    './composables/**/*.{js,ts}',
    './plugins/**/*.{js,ts}',
    './utils/**/*.{js,ts}',
    './app.vue',
    './error.vue',
  ],
  theme: {
    extend: {
      colors: {
        ink: '#121212',
        panel: '#1c1c1c',
        card: '#222222',
        line: '#2a2a2a',
        muted: '#8b8b8b',
        brand: { DEFAULT: '#6a2cf5', soft: '#7c43ff' },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
}