import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["src/**/*.test.ts"],
          exclude: ["src/**/*.int.test.ts"],
        },
      },
      {
        // The whole Nest app over HTTP against a real Postgres and Redis (TEST_DATABASE_URL, TEST_REDIS_URL).
        test: {
          name: "integration",
          include: ["src/**/*.int.test.ts"],
          globalSetup: ["test/global-setup.ts"],
          pool: "forks",
          poolOptions: { forks: { singleFork: true } },
          hookTimeout: 120_000,
          testTimeout: 20_000,
        },
      },
    ],
  },
});
