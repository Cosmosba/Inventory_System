import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

/**
 * The backend API runs separately (server/, default http://127.0.0.1:5000).
 * The dev and preview servers proxy /api to it, so the browser only talks to
 * the frontend origin: the session cookie stays first-party and the backend's
 * Origin check sees the frontend origin (http://localhost:5173).
 *
 * Override the target with VITE_DEV_BACKEND_URL in .env.local (see .env.example).
 */
const DEFAULT_BACKEND_URL = 'http://127.0.0.1:5000'

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), '')
  const backendUrl = environment.VITE_DEV_BACKEND_URL || DEFAULT_BACKEND_URL
  // Keep the browser's Origin header intact: the backend's CSRF check compares
  // it with FRONTEND_ORIGIN.
  const apiProxy = { '/api': { target: backendUrl, changeOrigin: false } }

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      host: 'localhost',
      port: 5173,
      strictPort: true,
      proxy: apiProxy,
    },
    preview: {
      host: 'localhost',
      port: 4173,
      strictPort: true,
      proxy: apiProxy,
    },
    build: {
      rolldownOptions: {
        output: {
          // Third-party libraries change rarely: separate chunks let browsers
          // keep them cached across application releases.
          codeSplitting: {
            groups: [
              { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 40 },
              { name: 'vendor-router', test: /node_modules[\\/](react-router|cookie|set-cookie-parser)[\\/]/, priority: 30 },
              { name: 'vendor-data', test: /node_modules[\\/]@tanstack[\\/]/, priority: 30 },
              {
                name: 'vendor-forms',
                test: /node_modules[\\/](zod|react-hook-form|@hookform)[\\/]/,
                priority: 30,
              },
              { name: 'vendor-ui', test: /node_modules[\\/]/, priority: 10 },
            ],
          },
        },
      },
    },
  }
})
