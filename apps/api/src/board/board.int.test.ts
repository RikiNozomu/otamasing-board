import type { INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";
import { Redis } from "ioredis";
import { io, type Socket } from "socket.io-client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ClientEvents, JoinReply, ServerEvents, WatchReply } from "@board/shared/board";
import { defaultColor } from "@board/shared/rooms";
import { db, startApi, TEST_ENV, wipe } from "../../test/app.js";
import { BoardStore } from "./board-store.js";

type Client = Socket<ServerEvents, ClientEvents>;

const shape = (id: string, x = 0) => ({ id: `shape:${id}`, typeName: "shape", type: "geo", x, y: 0, props: {} });

describe("live board", () => {
  let app: INestApplication;
  let url: string;
  const redis = new Redis(TEST_ENV.REDIS_URL);
  const sockets: Client[] = [];

  beforeAll(async () => {
    app = await startApi();
    await app.listen(0, "127.0.0.1");
    url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });
  beforeEach(async () => {
    await wipe();
    await redis.flushdb();
  });
  afterEach(() => {
    for (const s of sockets.splice(0)) s.disconnect();
  });
  afterAll(async () => {
    await app.close();
    await redis.quit();
  });

  /** Sign up and return the session cookie plus the user's id. */
  async function person(username: string) {
    const res = await request(app.getHttpServer()).post("/api/auth/register").send({ username, password: "password1", displayName: username }).expect(201);
    const cookie = (res.headers["set-cookie"] as unknown as string[])[0]!.split(";")[0]!;
    return { cookie, id: res.body.id as string };
  }
  const http = (cookie: string) => ({
    post: (path: string, body?: object) => request(app.getHttpServer()).post(path).set("Cookie", cookie).send(body),
    patch: (path: string, body: object) => request(app.getHttpServer()).patch(path).set("Cookie", cookie).send(body),
    get: (path: string) => request(app.getHttpServer()).get(path).set("Cookie", cookie),
  });

  /** An owner with a room and a member in it. */
  async function room() {
    const owner = await person("owner");
    const member = await person("member");
    const { body } = await http(owner.cookie).post("/api/rooms", { name: "Japan Cup" }).expect(201);
    await http(owner.cookie).post(`/api/rooms/${body.id}/members`, { username: "member" }).expect(201);
    return { owner, member, roomId: body.id as string };
  }

  function connect(cookie?: string, present = false): Client {
    const s: Client = io(url, { transports: ["websocket"], extraHeaders: cookie ? { cookie } : {}, auth: present ? { present } : {}, reconnection: false, forceNew: true });
    sockets.push(s);
    return s;
  }
  const join = (s: Client, roomId: string) => new Promise<JoinReply>((resolve) => s.emit("join", roomId, resolve));
  const watch = (s: Client, token: string) => new Promise<WatchReply>((resolve) => s.emit("watch", token, resolve));
  const next = <E extends keyof ServerEvents>(s: Client, event: E) =>
    new Promise<Parameters<ServerEvents[E]>[0]>((resolve) => s.once(event, ((m: Parameters<ServerEvents[E]>[0]) => resolve(m)) as never));

  it("refuses a socket without a session", async () => {
    const s = connect();
    const err = await new Promise<Error>((resolve) => s.on("connect_error", resolve));
    expect(err.message).toBe("login");
  });

  it("refuses to join a room the user is not in", async () => {
    const { roomId } = await room();
    const stranger = await person("stranger");
    expect(await join(connect(stranger.cookie), roomId)).toMatchObject({ ok: false });
  });

  it("shares an edit with the room, keeps it in Redis and flushes it to Postgres", async () => {
    const { owner, member, roomId } = await room();
    const a = connect(owner.cookie);
    const b = connect(member.cookie);
    expect(await join(a, roomId)).toEqual({ ok: true, records: {}, canEdit: true, canFrame: true, color: defaultColor(owner.id), peers: [] });
    await join(b, roomId);

    const [toA, toB] = [next(a, "diff"), next(b, "diff")];
    a.emit("diff", { seq: 1, put: [shape("one")], remove: [] });
    expect(await toB).toEqual({ seq: 1, put: [shape("one")], remove: [], from: a.id });
    expect((await toA).from).toBe(a.id); // the sender gets its echo, which marks the edit as stored
    expect(JSON.parse((await redis.hget(`board:${roomId}`, "shape:one"))!)).toEqual(shape("one"));

    await app.get(BoardStore).flushAll();
    expect((await db.boardSnapshot.findUniqueOrThrow({ where: { roomId } })).records).toEqual({ "shape:one": shape("one") });
  });

  it("writes the board to Postgres when the last person leaves, and loads it back", async () => {
    const { owner, roomId } = await room();
    const a = connect(owner.cookie);
    await join(a, roomId);
    const echo = next(a, "diff");
    a.emit("diff", { seq: 1, put: [shape("one"), shape("two")], remove: [] });
    await echo;
    const removed = next(a, "diff");
    a.emit("diff", { seq: 2, put: [], remove: ["shape:two"] });
    await removed;
    const before = (await db.room.findUniqueOrThrow({ where: { id: roomId } })).activityAt;
    a.disconnect();
    await expect.poll(() => redis.exists(`board:${roomId}`)).toBe(0);
    expect((await db.room.findUniqueOrThrow({ where: { id: roomId } })).activityAt > before).toBe(true);
    expect((await db.boardSnapshot.findUniqueOrThrow({ where: { roomId } })).records).toEqual({ "shape:one": shape("one") });

    const again = await join(connect(owner.cookie), roomId);
    expect(again).toMatchObject({ ok: true, records: { "shape:one": shape("one") } });
  });

  it("does not count a blank first page as room activity", async () => {
    const { owner, roomId } = await room();
    const before = (await db.room.findUniqueOrThrow({ where: { id: roomId } })).activityAt;
    const a = connect(owner.cookie);
    await join(a, roomId);
    const echo = next(a, "diff");
    a.emit("diff", { seq: 1, put: [{ id: "page:page", typeName: "page", name: "Page 1" }], remove: [] });
    await echo;
    a.disconnect();
    await expect.poll(() => db.boardSnapshot.count({ where: { roomId } })).toBe(1);
    expect((await db.room.findUniqueOrThrow({ where: { id: roomId } })).activityAt).toEqual(before);
  });

  it("refuses edits from view-only members and records editors may not store", async () => {
    const { owner, member, roomId } = await room();
    const a = connect(owner.cookie);
    const b = connect(member.cookie);
    await join(a, roomId);
    await join(b, roomId);

    const bad = next(a, "reset");
    a.emit("diff", { seq: 1, put: [{ id: "instance:instance", typeName: "instance" }], remove: [] } as never);
    expect(await bad).toEqual({ records: {}, canEdit: true, canFrame: true });

    const access = next(b, "access");
    await http(owner.cookie).patch(`/api/rooms/${roomId}`, { membersCanEdit: false }).expect(200);
    expect(await access).toEqual({ canEdit: false, canFrame: false });
    const reset = next(b, "reset");
    b.emit("diff", { seq: 1, put: [shape("sneaky")], remove: [] });
    expect(await reset).toEqual({ records: {}, canEdit: false, canFrame: false });
    expect(await redis.hget(`board:${roomId}`, "shape:sneaky")).toBeNull();
  });

  it("relays presence under the user's own name and shows it to people who join later", async () => {
    const { owner, member, roomId } = await room();
    const a = connect(owner.cookie);
    const b = connect(member.cookie);
    await join(a, roomId);
    await join(b, roomId);
    const presence = { id: "instance_presence:a", typeName: "instance_presence", userId: `user:${owner.id}`, userName: "fake", cursor: { x: 1, y: 2 } };
    const seen = next(b, "presence");
    a.emit("presence", { ...presence, userId: "user:someone-else" }); // ignored
    a.emit("presence", presence);
    const relayed = { ...presence, userName: "owner", color: defaultColor(owner.id) };
    expect(await seen).toEqual({ from: a.id, record: relayed });

    const late = connect(member.cookie);
    expect(await join(late, roomId)).toMatchObject({ peers: [{ from: a.id, record: relayed }] });
    const left = next(b, "leave");
    const aId = a.id;
    a.disconnect();
    expect(await left).toEqual({ from: aId });
  });

  it("puts a member's colour on their presence, and the owner can change it live", async () => {
    const { owner, member, roomId } = await room();
    const a = connect(owner.cookie);
    const b = connect(member.cookie);
    await join(a, roomId);
    expect(await join(b, roomId)).toMatchObject({ color: defaultColor(member.id) });
    const presence = { id: "instance_presence:b", typeName: "instance_presence", userId: `user:${member.id}`, color: "#FF0000" };
    const first = next(a, "presence");
    b.emit("presence", presence);
    expect((await first).record.color).toBe(defaultColor(member.id)); // not the colour the client claimed

    const mine = next(b, "color");
    const theirs = next(a, "presence");
    await request(app.getHttpServer()).put(`/api/rooms/${roomId}/members/${member.id}/color`).set("Cookie", owner.cookie).send({ color: "#E34BA9" }).expect(200);
    expect(await mine).toEqual({ userId: member.id, color: "#E34BA9" });
    expect((await theirs).record.color).toBe("#E34BA9");
  });

  it("sends a banned member out, and everyone when the room is deleted", async () => {
    const { owner, member, roomId } = await room();
    const a = connect(owner.cookie);
    const b = connect(member.cookie);
    await join(a, roomId);
    await join(b, roomId);
    const banned = next(b, "kicked");
    await http(owner.cookie).post(`/api/rooms/${roomId}/bans/${member.id}`).expect(201);
    expect(await banned).toEqual({ reason: "banned" });

    const deleted = next(a, "kicked");
    await request(app.getHttpServer()).delete(`/api/rooms/${roomId}`).set("Cookie", owner.cookie).expect(204);
    expect(await deleted).toEqual({ reason: "deleted" });
  });

  it("lets only the owner move the presentation frame, unless they allow everyone", async () => {
    const { owner, member, roomId } = await room();
    const a = connect(owner.cookie);
    const b = connect(member.cookie);
    await join(a, roomId);
    expect(await join(b, roomId)).toMatchObject({ canEdit: true, canFrame: false });
    const screen = { ...shape("screen"), type: "screen" };
    const another = { ...shape("screen-page2"), type: "screen" }; // a screen on another page

    const refused = next(b, "reset");
    b.emit("diff", { seq: 1, put: [screen], remove: [] });
    expect(await refused).toMatchObject({ canFrame: false });
    expect(await redis.hget(`board:${roomId}`, "shape:screen")).toBeNull();
    const refusedToo = next(b, "reset");
    b.emit("diff", { seq: 1, put: [{ ...another, id: "shape:anything" }], remove: [] }); // a screen by its type, whatever its id
    await refusedToo;

    const access = next(b, "access");
    await http(owner.cookie).patch(`/api/rooms/${roomId}`, { frameEveryone: true }).expect(200);
    expect(await access).toEqual({ canEdit: true, canFrame: true });
    const echo = next(b, "diff");
    b.emit("diff", { seq: 2, put: [screen], remove: [] });
    await echo;
    expect(await redis.hget(`board:${roomId}`, "shape:screen")).not.toBeNull();
    const echo2 = next(b, "diff");
    b.emit("diff", { seq: 3, put: [another], remove: [] });
    await echo2;
    expect(await redis.hget(`board:${roomId}`, "shape:screen-page2")).not.toBeNull();
  });

  it("shows the board to a presentation link without signing in, until the owner replaces the link", async () => {
    const { owner, roomId } = await room();
    const a = connect(owner.cookie);
    await join(a, roomId);
    const echo = next(a, "diff");
    a.emit("diff", { seq: 1, put: [shape("one")], remove: [] });
    await echo;

    expect(await watch(connect(undefined, true), "nope")).toMatchObject({ ok: false });
    const { body } = await http(owner.cookie).get(`/api/rooms/${roomId}`).expect(200); // always on: the room has a link from the start
    const viewer = connect(undefined, true);
    expect(await watch(viewer, body.presentToken)).toEqual({ ok: true, name: "Japan Cup", cursorFadeSec: 3, records: { "shape:one": shape("one") }, peers: [] });

    // It sees edits and cursors, can't edit and sends no cursor of its own.
    const seen = next(viewer, "diff");
    a.emit("diff", { seq: 2, put: [shape("two")], remove: [] });
    expect((await seen).put).toEqual([shape("two")]);
    viewer.emit("diff", { seq: 1, put: [shape("sneaky")], remove: [] });
    viewer.emit("presence", { id: "instance_presence:v", typeName: "instance_presence", userId: "user:v" });
    const fade = next(viewer, "present");
    await http(owner.cookie).patch(`/api/rooms/${roomId}`, { cursorFadeSec: 5 }).expect(200);
    expect(await fade).toEqual({ cursorFadeSec: 5 });
    expect(await redis.hget(`board:${roomId}`, "shape:sneaky")).toBeNull();

    const closed = next(viewer, "kicked");
    const fresh = (await http(owner.cookie).post(`/api/rooms/${roomId}/present-link`).expect(201)).body.presentToken;
    expect(await closed).toEqual({ reason: "closed" });
    expect(fresh).not.toBe(body.presentToken);
    expect(await watch(connect(undefined, true), fresh)).toMatchObject({ ok: true });
    expect(await watch(connect(undefined, true), body.presentToken)).toMatchObject({ ok: false });
  });
});
