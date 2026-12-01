import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { createPrismaClient } from "@board/db";
import { SESSION_COOKIE } from "@board/shared/auth";
import request from "supertest";
import { inject } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/configure.js";
import type { Env } from "../src/env.js";

export const TEST_ENV: Env = {
  DATABASE_URL: inject("databaseUrl"),
  REDIS_URL: inject("redisUrl"),
  PORT: 0,
  HOST: "127.0.0.1",
  WEB_DIST: "/nonexistent",
  COOKIE_SECURE: false,
};

/** The whole api on the test database and Redis. Close it in afterAll. */
export async function startApi(env: Partial<Env> = {}): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot({ ...TEST_ENV, ...env })] }).compile();
  const app = configureApp(moduleRef.createNestApplication<NestExpressApplication>({ logger: process.env.TEST_LOG ? undefined : false }));
  await app.init();
  return app;
}

/** A Prisma client of the tests' own, for arranging data and checking what the api wrote. */
export const db = createPrismaClient(inject("databaseUrl"));

/** Empty every table, so each test file starts clean. */
export async function wipe() {
  await db.$executeRawUnsafe(`TRUNCATE "User", "Session", "Room", "RoomMember", "BoardSnapshot", "AuditLog" CASCADE`);
}

/** Sign up through the api and return a supertest agent that keeps the session cookie. */
export async function signedUp(app: INestApplication, username = "nop", password = "password1") {
  const agent = request.agent(app.getHttpServer());
  await agent.post("/api/auth/register").send({ username, password, displayName: username }).expect(201);
  return agent;
}

export { SESSION_COOKIE };
