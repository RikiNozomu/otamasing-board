import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApi } from "../../test/app.js";

describe("GET /api/health", () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await startApi();
  });
  afterAll(() => app.close());

  it("answers ok when Postgres and Redis are reachable", async () => {
    const res = await request(app.getHttpServer()).get("/api/health").expect(200);
    expect(res.body).toEqual({ status: "ok", postgres: "ok", redis: "ok" });
  });
});
