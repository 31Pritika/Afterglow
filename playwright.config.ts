import { defineConfig, devices } from '@playwright/test';

// Tests run their own servers on separate ports so a dev server with a real AI key is never used:
// the backend is forced offline (AI_FORCE_FALLBACK=1) to keep runs deterministic and free.
const PORT = 5174;
const API_PORT = 8010;
const PYTHON_BIN = process.platform === 'win32' ? '.venv\\Scripts\\' : '.venv/bin/';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `${process.env.CI ? '' : PYTHON_BIN}uvicorn app.main:app --port ${API_PORT}`,
      cwd: 'backend',
      url: `http://localhost:${API_PORT}/api/health`,
      env: { AI_FORCE_FALLBACK: '1' },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `npm --prefix frontend run dev -- --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      env: { API_TARGET: `http://localhost:${API_PORT}` },
      reuseExistingServer: !process.env.CI,
    },
  ],
});
