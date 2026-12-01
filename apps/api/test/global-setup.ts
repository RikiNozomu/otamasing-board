import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
    redisUrl: string;
  }
}

/**
 * Integration tests need a Postgres and a Redis they may wipe: TEST_DATABASE_URL and TEST_REDIS_URL
 * (CI starts both as services). The migrations from packages/db are applied first.
 */
export function setup(project: TestProject) {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  const redisUrl = process.env.TEST_REDIS_URL;
  if (!databaseUrl || !redisUrl) throw new Error("Set TEST_DATABASE_URL and TEST_REDIS_URL to run the integration tests");
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    cwd: fileURLToPath(new URL("../../../packages/db", import.meta.url)),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: "pipe",
  });
  project.provide("databaseUrl", databaseUrl);
  project.provide("redisUrl", redisUrl);
}
