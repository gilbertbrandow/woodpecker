import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { sentryVitePlugin } from '@sentry/vite-plugin'

const backendUrl = process.env.VITE_BACKEND_URL ?? 'http://localhost:8000'
const trimmedSentryRelease = process.env.VITE_SENTRY_RELEASE?.trim()
const sentryRelease = trimmedSentryRelease === '' ? undefined : trimmedSentryRelease

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    sentryVitePlugin({
      org: 'woodpecker-n0',
      project: 'woodpecker-frontend',
      release: { name: sentryRelease, setCommits: false },
    }),
  ],
  build: {
    sourcemap: true,
    assetsInlineLimit: (filePath) => (filePath.includes('/src/assets/piece/') ? false : undefined),
  },
  server: {
    proxy: {
      '/api': {
        target: backendUrl,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
