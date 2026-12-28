import { defineConfig } from 'vite'

export default defineConfig({
  base: './', // the build runs from any folder or host
  // Never 5173: that one is wanted for other work, so stop instead of picking another port.
  server: { port: 5174, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
})
