import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { INestApplication } from "@nestjs/common";
import S3rver from "s3rver";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { signedUp, startApi, wipe } from "../../test/app.js";

const WEBP = Buffer.from("RIFF\x24\x00\x00\x00WEBPVP8 picture bytes", "latin1");

describe("board pictures", () => {
  let s3: S3rver;
  let app: INestApplication;
  beforeAll(async () => {
    // A local stand-in for Cloudflare R2.
    s3 = new S3rver({ port: 0, address: "127.0.0.1", silent: true, directory: mkdtempSync(join(tmpdir(), "s3rver-")), configureBuckets: [{ name: "board", configs: [] }] });
    const { port } = await s3.run();
    app = await startApi({ S3_ENDPOINT: `http://127.0.0.1:${port}`, S3_BUCKET: "board", S3_ACCESS_KEY_ID: "S3RVER", S3_SECRET_ACCESS_KEY: "S3RVER" });
  });
  beforeEach(wipe);
  afterAll(async () => {
    await app.close();
    await s3.close();
  });

  it("stores a member's picture in the bucket and serves it to anyone with the link", async () => {
    const owner = await signedUp(app, "owner");
    const room = (await owner.post("/api/rooms").send({ name: "Pictures" }).expect(201)).body;
    const { src } = (await owner.post(`/api/rooms/${room.id}/assets`).set("Content-Type", "image/webp").send(WEBP).expect(201)).body;
    expect(src).toMatch(new RegExp(`^/api/assets/rooms/${room.id}/[\\w-]+\\.webp$`));

    // No sign-in needed (presentation viewers), and the file can't be run as a page.
    const got = await request(app.getHttpServer()).get(src).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => done(null, Buffer.concat(chunks)));
    }).expect(200);
    expect(got.body).toEqual(WEBP);
    expect(got.headers).toMatchObject({ "content-type": "image/webp", "x-content-type-options": "nosniff" });
    await request(app.getHttpServer()).get(`/api/assets/rooms/${room.id}/missing.webp`).expect(404);
  });

  it("takes pictures only from people who may edit the room, and only pictures", async () => {
    const owner = await signedUp(app, "owner");
    const guest = await signedUp(app, "guest");
    const stranger = await signedUp(app, "stranger");
    const room = (await owner.post("/api/rooms").send({ name: "Pictures" }).expect(201)).body;
    await owner.post(`/api/rooms/${room.id}/members`).send({ username: "guest" }).expect(201);
    await owner.patch(`/api/rooms/${room.id}`).send({ membersCanEdit: false }).expect(200);

    await stranger.post(`/api/rooms/${room.id}/assets`).set("Content-Type", "image/webp").send(WEBP).expect(404);
    await guest.post(`/api/rooms/${room.id}/assets`).set("Content-Type", "image/webp").send(WEBP).expect(403);
    await owner.post(`/api/rooms/${room.id}/assets`).set("Content-Type", "text/html").send("<script>alert(1)</script>").expect(415);
  });

  it("answers 503 without storage set up, so the board keeps the picture inline", async () => {
    const plain = await startApi();
    try {
      const owner = await signedUp(plain, "owner");
      const room = (await owner.post("/api/rooms").send({ name: "Pictures" }).expect(201)).body;
      await owner.post(`/api/rooms/${room.id}/assets`).set("Content-Type", "image/webp").send(WEBP).expect(503);
    } finally {
      await plain.close();
    }
  });
});
