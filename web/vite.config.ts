import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  // The repo's `.env.local` (`pnpm wt env` / porlocal): this checkout's dev port and the daemon to proxy to.
  const env = { ...loadEnv(mode, '..', ''), ...process.env }
  const daemon = `http://127.0.0.1:${env.BRAIN_PORT || 3201}`
  return {
    plugins: [
      // SPA mode: the build is static files the daemon serves; Start never runs a server of its own.
      tanstackStart({ spa: { enabled: true } }),
      viteReact(),
    ],
    // The client build is committed (web/build): an install from GitHub serves it without building. The server build
    // (web/dist) only prerenders the SPA shell.
    environments: { client: { build: { outDir: 'build', emptyOutDir: true } } },
    // One local page: bundle size matters little, no code splitting needed.
    build: { chunkSizeWarningLimit: 3000 },
    server: {
      port: Number(env.WEB_PORT) || 3200,
      strictPort: true,
      // changeOrigin: the daemon only answers a 127.0.0.1 / localhost Host header.
      proxy: { '/api': { target: daemon, changeOrigin: true } },
    },
  }
})
