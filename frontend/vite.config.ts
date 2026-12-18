import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      // Tests point this at their own offline backend (see playwright.config.ts).
      '/api': process.env.API_TARGET ?? 'http://localhost:8000',
    },
  },
})
