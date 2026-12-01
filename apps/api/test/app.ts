import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { API_PREFIX } from "@board/shared/api";
import { inject } from "vitest";
import { AppModule } from "../src/app.module.js";
import type { Env } from "../src/env.js";

export const TEST_ENV: Env = {
  DATABASE_URL: inject("databaseUrl"),
  REDIS_URL: inject("redisUrl"),
  PORT: 0,
  HOST: "127.0.0.1",
  WEB_DIST: "/nonexistent",
};

/** The whole api on the test database and Redis. Close it in afterAll. */
export async function startApi(env: Partial<Env> = {}): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot({ ...TEST_ENV, ...env })] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix(API_PREFIX);
  await app.init();
  return app;
}
