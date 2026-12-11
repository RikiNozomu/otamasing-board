import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db, signedUp, startApi, wipe } from "../../test/app.js";

describe("accounts", () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await startApi();
  });
  beforeEach(wipe);
  afterAll(() => app.close());

  it("signs up, stays signed in, and signs out", async () => {
    const agent = await signedUp(app, "Nop");
    const me = await agent.get("/api/me").expect(200);
    expect(me.body).toMatchObject({ username: "nop", displayName: "Nop", role: "USER", avatarUrl: null });
    await agent.post("/api/auth/logout").expect(204);
    await agent.get("/api/me").expect(401);
    expect(await db.session.count()).toBe(0);
  });

  it("refuses a taken username and bad input", async () => {
    await signedUp(app, "nop");
    const taken = await request(app.getHttpServer()).post("/api/auth/register").send({ username: "NOP", password: "password1", displayName: "x" });
    expect(taken.status).toBe(409);
    const short = await request(app.getHttpServer()).post("/api/auth/register").send({ username: "ab", password: "password1", displayName: "x" });
    expect(short.status).toBe(400);
    expect(short.body.message).toContain("ชื่อผู้ใช้");
  });

  it("signs in with the right password only, and never a suspended user", async () => {
    await signedUp(app, "nop", "password1");
    const http = () => request(app.getHttpServer());
    await http().post("/api/auth/login").send({ username: "nop", password: "wrong-pass" }).expect(401);
    await http().post("/api/auth/login").send({ username: "nobody", password: "password1" }).expect(401);
    const ok = await http().post("/api/auth/login").send({ username: " NOP ", password: "password1" }).expect(200);
    expect(ok.headers["set-cookie"]?.[0]).toMatch(/board_session=.+HttpOnly/);
    await db.user.update({ where: { username: "nop" }, data: { suspended: true } });
    await http().post("/api/auth/login").send({ username: "nop", password: "password1" }).expect(401);
  });

  it("kicks out a suspended user's open session", async () => {
    const agent = await signedUp(app);
    await db.user.update({ where: { username: "nop" }, data: { suspended: true } });
    await agent.get("/api/me").expect(401);
  });

  it("changes the display name and the password", async () => {
    const agent = await signedUp(app, "nop", "password1");
    const other = request.agent(app.getHttpServer());
    await other.post("/api/auth/login").send({ username: "nop", password: "password1" }).expect(200);
    await agent.patch("/api/me").send({ displayName: "  สนทนา  " }).expect(200);
    await agent.put("/api/me/password").send({ current: "nope", next: "password2" }).expect(401);
    await agent.put("/api/me/password").send({ current: "password1", next: "password2" }).expect(204);
    // This browser stays in; the other one is signed out.
    expect((await agent.get("/api/me").expect(200)).body.displayName).toBe("สนทนา");
    await other.get("/api/me").expect(401);
  });

  it("stores and serves a WebP profile picture", async () => {
    const agent = await signedUp(app);
    const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(20)]);
    await agent.put("/api/me/avatar").set("content-type", "image/webp").send(Buffer.from("not a picture")).expect(415);
    const me = (await agent.put("/api/me/avatar").set("content-type", "image/webp").send(webp).expect(200)).body;
    expect(me.avatarUrl).toMatch(/^\/api\/users\/.+\/avatar\?v=\d+$/);
    const img = await request(app.getHttpServer()).get(me.avatarUrl).expect(200);
    expect(img.headers["content-type"]).toBe("image/webp");
    expect(Buffer.compare(img.body, webp)).toBe(0);
    expect((await agent.delete("/api/me/avatar").expect(200)).body.avatarUrl).toBeNull();
  });

  it("guards every route but health and sign-in", async () => {
    await request(app.getHttpServer()).get("/api/me").expect(401);
    await request(app.getHttpServer()).get("/api/health").expect(200);
  });
});

describe("built-in admin", () => {
  beforeAll(wipe);

  it("is created from ADMIN_PASSWORD and follows a password change", async () => {
    let app = await startApi({ ADMIN_PASSWORD: "first-pass" });
    const login = (pw: string) => request(app.getHttpServer()).post("/api/auth/login").send({ username: "admin", password: pw });
    expect((await login("first-pass").expect(200)).body.role).toBe("ADMIN");
    await app.close();
    app = await startApi({ ADMIN_PASSWORD: "second-pass" });
    await login("first-pass").expect(401);
    await login("second-pass").expect(200);
    expect(await db.session.count({ where: { user: { username: "admin" } } })).toBe(1);
    await app.close();
  });
});
