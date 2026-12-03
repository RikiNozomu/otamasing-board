import { z } from "zod";

/**
 * Live boards: tldraw records travel over socket.io. Only document records (what the board is made of) are
 * stored and shared; presence (cursors, selections, lasers) is relayed and never stored.
 */
export const DOCUMENT_TYPES = ["document", "page", "shape", "binding", "asset", "user"] as const;

export type BoardRecord = { id: string; typeName: string } & Record<string, unknown>;
/** A board's records by id. */
export type BoardRecords = Record<string, BoardRecord>;

const recordId = z.string().min(3).max(200);

/** A record whose id matches its type ("shape:abc" is a shape), so no one can store editor-only records. */
const documentRecord = z
  .looseObject({ id: recordId, typeName: z.enum(DOCUMENT_TYPES) })
  .refine((r) => r.id.startsWith(`${r.typeName}:`), "record id does not match its type");

/** What a client sends after its own edit. `seq` counts that client's diffs, so it can recognise the echo. */
export const boardDiff = z.object({
  seq: z.number().int().nonnegative(),
  put: z.array(documentRecord).max(5000),
  remove: z.array(recordId).max(5000),
});
export type BoardDiff = { seq: number; put: BoardRecord[]; remove: string[] };

export const presenceRecord = z
  .looseObject({ id: recordId, typeName: z.literal("instance_presence"), userId: z.string() })
  .refine((r) => r.id.startsWith("instance_presence:"), "record id does not match its type");

/** tldraw's user record id for one of our users. */
export const boardUserId = (userId: string) => `user:${userId}`;

/** Presentation screens (one a page) have ids starting with this. Only the owner may change them unless they allow everyone. */
export const SCREEN_ID = "shape:screen";

type Peers = { from: string; record: BoardRecord }[];
/** `color`: this member's cursor and laser colour in the room. */
export type JoinReply = { ok: true; records: BoardRecords; canEdit: boolean; canFrame: boolean; color: string; peers: Peers } | { ok: false; error: string };
/** What the presentation view gets for a presentation link. */
export type WatchReply = { ok: true; records: BoardRecords; peers: Peers; name: string; cursorFadeSec: number } | { ok: false; error: string };

/** Server → client. A diff goes to everyone in the room, its sender too, in the order the server stored it. */
/** Why the server sent someone out: banned from the room, the room deleted, the presentation closed, or the account suspended. */
export type KickReason = "banned" | "deleted" | "closed" | "suspended";

export type ServerEvents = {
  diff: (m: BoardDiff & { from: string }) => void;
  /** The whole board again, after the server refused this client's edit. */
  reset: (m: { records: BoardRecords; canEdit: boolean; canFrame: boolean }) => void;
  presence: (m: { from: string; record: BoardRecord }) => void;
  leave: (m: { from: string }) => void;
  /** The owner switched view-only, or who may move the presentation frame. */
  access: (m: { canEdit: boolean; canFrame: boolean }) => void;
  /** A member's cursor and laser colour changed (by them or the owner). */
  color: (m: { userId: string; color: string }) => void;
  /** The owner changed the presentation's settings (to presentation viewers). */
  present: (m: { cursorFadeSec: number }) => void;
  /** Banned, the room was deleted, or (to presentation viewers) the presentation was turned off or its link replaced. */
  kicked: (m: { reason: KickReason }) => void;
};

export type ClientEvents = {
  join: (roomId: string, reply: (r: JoinReply) => void) => void;
  /** Watch a room by its presentation link, without signing in. */
  watch: (token: string, reply: (r: WatchReply) => void) => void;
  diff: (d: BoardDiff) => void;
  presence: (record: BoardRecord) => void;
};

/** Pictures on a board are stored as files (Cloudflare R2) of these types, at most this size each. */
export const ASSET_TYPES = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif" } as const;
export const ASSET_MAX_BYTES = 5_000_000;
