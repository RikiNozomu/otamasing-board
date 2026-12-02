import type { INestApplication } from "@nestjs/common";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db, signedUp, startApi, wipe } from "../../test/app.js";

describe("rooms", () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await startApi();
  });
  beforeEach(wipe);
  afterAll(() => app.close());

  async function roomOf(owner: Awaited<ReturnType<typeof signedUp>>, name = "Japan Cup") {
    return (await owner.post("/api/rooms").send({ name }).expect(201)).body;
  }

  it("creates a room the owner can edit and see in the list", async () => {
    const owner = await signedUp(app, "owner");
    const room = await roomOf(owner);
    expect(room).toMatchObject({ name: "Japan Cup", isOwner: true, canEdit: true, memberCount: 1, inviteToken: null, banned: [] });
    expect((await owner.get("/api/rooms").expect(200)).body.map((r: { id: string }) => r.id)).toEqual([room.id]);
  });

  it("lists rooms by latest activity", async () => {
    const owner = await signedUp(app, "owner");
    const a = await roomOf(owner, "A");
    const b = await roomOf(owner, "B");
    await db.room.update({ where: { id: a.id }, data: { activityAt: new Date(Date.now() + 60_000) } });
    expect((await owner.get("/api/rooms").expect(200)).body.map((r: { name: string }) => r.name)).toEqual(["A", "B"]);
    expect(b.id).toBeTruthy();
  });

  it("hides a room from people who are not in it", async () => {
    const owner = await signedUp(app, "owner");
    const stranger = await signedUp(app, "stranger");
    const room = await roomOf(owner);
    await stranger.get(`/api/rooms/${room.id}`).expect(404);
    expect((await stranger.get("/api/rooms").expect(200)).body).toEqual([]);
  });

  it("only the owner invites, changes settings, bans and deletes", async () => {
    const owner = await signedUp(app, "owner");
    const guest = await signedUp(app, "guest");
    const room = await roomOf(owner);
    await owner.post(`/api/rooms/${room.id}/members`).send({ username: "nobody" }).expect(404);
    const after = (await owner.post(`/api/rooms/${room.id}/members`).send({ username: "GUEST" }).expect(201)).body;
    expect(after.members.map((m: { username: string }) => m.username)).toEqual(["owner", "guest"]);

    const seen = (await guest.get(`/api/rooms/${room.id}`).expect(200)).body;
    expect(seen).toMatchObject({ isOwner: false, canEdit: true, banned: null, inviteToken: null });
    for (const call of [
      guest.patch(`/api/rooms/${room.id}`).send({ name: "x" }),
      guest.post(`/api/rooms/${room.id}/members`).send({ username: "owner" }),
      guest.post(`/api/rooms/${room.id}/bans/${seen.owner.id}`),
      guest.post(`/api/rooms/${room.id}/invite-link`),
      guest.delete(`/api/rooms/${room.id}`),
    ]) {
      expect((await call).status).toBe(403);
    }
  });

  it("members pick their own cursor colour, the owner picks anyone's", async () => {
    const owner = await signedUp(app, "owner");
    const guest = await signedUp(app, "guest");
    const room = await roomOf(owner);
    await owner.post(`/api/rooms/${room.id}/members`).send({ username: "guest" }).expect(201);
    const [ownerId, guestId] = [(await owner.get("/api/me")).body.id, (await guest.get("/api/me")).body.id];
    const colorOf = (r: { members: { id: string; color: string }[] }, id: string) => r.members.find((m) => m.id === id)?.color;

    expect(colorOf((await guest.put(`/api/rooms/${room.id}/members/${guestId}/color`).send({ color: "#39B178" }).expect(200)).body, guestId)).toBe("#39B178");
    await guest.put(`/api/rooms/${room.id}/members/${ownerId}/color`).send({ color: "#39B178" }).expect(403);
    await guest.put(`/api/rooms/${room.id}/members/${guestId}/color`).send({ color: "red" }).expect(400); // only #RRGGBB
    expect(colorOf((await guest.put(`/api/rooms/${room.id}/members/${guestId}/color`).send({ color: "#12ab34" }).expect(200)).body, guestId)).toBe("#12AB34"); // any RGB
    expect(colorOf((await owner.put(`/api/rooms/${room.id}/members/${guestId}/color`).send({ color: "#E34BA9" }).expect(200)).body, guestId)).toBe("#E34BA9");
    await owner.put(`/api/rooms/${room.id}/members/nobody/color`).send({ color: "#E34BA9" }).expect(404);
  });

  it("the view-only toggle stops members, not the owner, from editing", async () => {
    const owner = await signedUp(app, "owner");
    const guest = await signedUp(app, "guest");
    const room = await roomOf(owner);
    await owner.post(`/api/rooms/${room.id}/members`).send({ username: "guest" }).expect(201);
    expect((await owner.patch(`/api/rooms/${room.id}`).send({ membersCanEdit: false }).expect(200)).body.canEdit).toBe(true);
    expect((await guest.get(`/api/rooms/${room.id}`).expect(200)).body.canEdit).toBe(false);
  });

  it("bans keep a user out until lifted, and lifting needs a fresh invite", async () => {
    const owner = await signedUp(app, "owner");
    const guest = await signedUp(app, "guest");
    const room = await roomOf(owner);
    const guestId = (await guest.get("/api/me")).body.id;
    await owner.post(`/api/rooms/${room.id}/members`).send({ username: "guest" }).expect(201);
    const link = (await owner.post(`/api/rooms/${room.id}/invite-link`).expect(201)).body.inviteToken;

    const banned = (await owner.post(`/api/rooms/${room.id}/bans/${guestId}`).expect(201)).body;
    expect(banned.banned.map((p: { username: string }) => p.username)).toEqual(["guest"]);
    await guest.get(`/api/rooms/${room.id}`).expect(404);
    await guest.post(`/api/invites/${link}`).expect(404);
    await owner.post(`/api/rooms/${room.id}/members`).send({ username: "guest" }).expect(409);

    await owner.delete(`/api/rooms/${room.id}/bans/${guestId}`).expect(200);
    await guest.get(`/api/rooms/${room.id}`).expect(404);
    await guest.post(`/api/invites/${link}`).expect(200);
    await guest.get(`/api/rooms/${room.id}`).expect(200);
  });

  it("joins by invite link until the owner replaces or turns it off", async () => {
    const owner = await signedUp(app, "owner");
    const guest = await signedUp(app, "guest");
    const room = await roomOf(owner);
    const first = (await owner.post(`/api/rooms/${room.id}/invite-link`).expect(201)).body.inviteToken;
    const second = (await owner.post(`/api/rooms/${room.id}/invite-link`).expect(201)).body.inviteToken;
    expect(second).not.toBe(first);
    await guest.post(`/api/invites/${first}`).expect(404);
    expect((await guest.post(`/api/invites/${second}`).expect(200)).body).toEqual({ roomId: room.id });
    await owner.delete(`/api/rooms/${room.id}/invite-link`).expect(200);
    await guest.post(`/api/invites/${second}`).expect(404);
  });

  it("deleting a room removes it for everyone", async () => {
    const owner = await signedUp(app, "owner");
    const room = await roomOf(owner);
    await owner.delete(`/api/rooms/${room.id}`).expect(204);
    await owner.get(`/api/rooms/${room.id}`).expect(404);
    expect(await db.roomMember.count()).toBe(0);
  });
});
