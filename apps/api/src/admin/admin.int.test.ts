import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db, signedUp, startApi, wipe } from "../../test/app.js";
import { AdminBootstrap } from "../auth/admin-bootstrap.js";
import { AuditService } from "./audit.service.js";

describe("admin", () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await startApi({ ADMIN_PASSWORD: "admin-pass-1" });
  });
  beforeEach(async () => {
    await wipe();
    await app.get(AdminBootstrap).onApplicationBootstrap(); // wipe() removed the built-in admin
  });
  afterAll(() => app.close());

  async function admin() {
    const agent = request.agent(app.getHttpServer());
    await agent.post("/api/auth/login").send({ username: "admin", password: "admin-pass-1" }).expect(200);
    return agent;
  }
  const idOf = async (username: string) => (await db.user.findUniqueOrThrow({ where: { username } })).id;

  it("is for admins only", async () => {
    const user = await signedUp(app, "coach");
    await user.get("/api/admin/users").expect(403);
    await request(app.getHttpServer()).get("/api/admin/status").expect(401);
  });

  it("resets a password, which signs the user out", async () => {
    const coach = await signedUp(app, "coach");
    const a = await admin();
    const row = (await a.get("/api/admin/users").expect(200)).body.find((u: { username: string }) => u.username === "coach");
    expect(row).toMatchObject({ role: "USER", suspended: false, rooms: 0 });
    await a.post(`/api/admin/users/${row.id}/password`).send({ password: "short" }).expect(400);
    await a.post(`/api/admin/users/${row.id}/password`).send({ password: "new-password" }).expect(204);
    await coach.get("/api/me").expect(401);
    const login = (password: string) => request(app.getHttpServer()).post("/api/auth/login").send({ username: "coach", password });
    await login("password1").expect(401);
    await login("new-password").expect(200);
  });

  it("suspends and lifts it, but not on itself", async () => {
    const coach = await signedUp(app, "coach");
    const a = await admin();
    const id = await idOf("coach");
    await a.post(`/api/admin/users/${await idOf("admin")}/suspend`).send({ suspended: true }).expect(400);
    await a.post(`/api/admin/users/${id}/suspend`).send({ suspended: true }).expect(204);
    await coach.get("/api/me").expect(401);
    const login = () => request(app.getHttpServer()).post("/api/auth/login").send({ username: "coach", password: "password1" });
    expect((await login().expect(401)).body.message).toBe("บัญชีนี้ถูกระงับ");
    await a.post(`/api/admin/users/${id}/suspend`).send({ suspended: false }).expect(204);
    await login().expect(200);
  });

  it("lists and deletes any room, and logs what owners and admins did", async () => {
    const owner = await signedUp(app, "owner");
    await signedUp(app, "guest");
    const room = (await owner.post("/api/rooms").send({ name: "Japan Cup" }).expect(201)).body;
    await owner.post(`/api/rooms/${room.id}/members`).send({ username: "guest" }).expect(201);
    await owner.post(`/api/rooms/${room.id}/bans/${await idOf("guest")}`).expect(201);
    await owner.delete(`/api/rooms/${room.id}/bans/${await idOf("guest")}`).expect(200);

    const a = await admin();
    expect((await a.get("/api/admin/rooms").expect(200)).body).toMatchObject([{ id: room.id, name: "Japan Cup", memberCount: 1, online: 0, flushedAt: null, unsaved: false }]);
    await a.delete(`/api/admin/rooms/${room.id}`).expect(204);
    await owner.get(`/api/rooms/${room.id}`).expect(404);

    const log = (await a.get("/api/admin/audit").expect(200)).body.map((e: { actor: string; action: string; target: string }) => [e.actor, e.action, e.target]);
    expect(log).toEqual([
      ["admin", "room.delete", '"Japan Cup"'],
      ["owner", "member.unban", '@guest ใน "Japan Cup"'],
      ["owner", "member.ban", '@guest ใน "Japan Cup"'],
      ["owner", "member.invite", '@guest ใน "Japan Cup"'],
    ]);
  });

  it("reports Redis and the flush round", async () => {
    const status = (await (await admin()).get("/api/admin/status").expect(200)).body;
    expect(status).toMatchObject({ redis: true, flushEveryMin: 15 });
  });

  it("forgets entries older than 30 days", async () => {
    await db.auditLog.createMany({
      data: [
        { actor: "admin", action: "room.delete", target: "old", at: new Date(Date.now() - 31 * 86_400_000) },
        { actor: "admin", action: "room.delete", target: "new" },
      ],
    });
    await app.get(AuditService).prune();
    expect((await db.auditLog.findMany()).map((e) => e.target)).toEqual(["new"]);
  });
});
