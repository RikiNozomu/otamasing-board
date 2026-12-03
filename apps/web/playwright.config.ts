import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3200);
const S3_PORT = Number(process.env.E2E_S3_PORT ?? 4569);

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // A Chromium already on the machine (e.g. a sandbox with another Playwright version); CI installs its own.
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      // A local stand-in for Cloudflare R2, where board pictures go.
      command: `npx s3rver -s -a 127.0.0.1 -p ${S3_PORT} -d ../../node_modules/.cache/e2e-s3 --configure-bucket board`,
      url: `http://127.0.0.1:${S3_PORT}/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      // The production setup: the built api serving the built web app. Run `npm run build` first.
      command: "node ../api/dist/main.js",
      url: `http://127.0.0.1:${PORT}/api/health`,
      reuseExistingServer: !process.env.CI,
      env: {
        DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/postgres",
        REDIS_URL: process.env.E2E_REDIS_URL ?? "redis://localhost:6379",
        PORT: String(PORT),
        HOST: "127.0.0.1",
        // The built-in admin for admin.spec.ts; a test-only password.
        ADMIN_PASSWORD: "e2e-admin-pass",
        S3_ENDPOINT: `http://127.0.0.1:${S3_PORT}`,
        S3_BUCKET: "board",
        S3_ACCESS_KEY_ID: "S3RVER",
        S3_SECRET_ACCESS_KEY: "S3RVER",
      },
    },
  ],
});
