import { z } from "zod";
import { username } from "./auth.js";

export const roomName = z.string().trim().min(1, "ใส่ชื่อห้อง").max(60, "ชื่อห้องยาวได้ไม่เกิน 60 ตัว");

export const createRoomBody = z.object({ name: roomName });
/** What the owner can change. Every field is optional; send only what changed. */
export const updateRoomBody = z
  .object({ name: roomName, membersCanEdit: z.boolean(), cursorFadeSec: z.number().int().min(3).max(5), frameEveryone: z.boolean() })
  .partial();
export const inviteBody = z.object({ username });

/** Cursor and laser colours a member can pick. No reds: red is the G1 badge's. */
export const CURSOR_COLORS = ["#FF802B", "#F0A30A", "#9D5BD2", "#7B66DC", "#4465E9", "#02B1CC", "#11B3A3", "#39B178", "#E34BA9"] as const;
/** A member's colour until they (or the owner) pick one: from their user id, so it stays put. */
export function defaultColor(userId: string) {
  let h = 0;
  for (const c of userId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return CURSOR_COLORS[h % CURSOR_COLORS.length]!;
}
export const colorBody = z.object({ color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "สีต้องเป็นรหัสแบบ #RRGGBB").transform((c) => c.toUpperCase()) });

export type Person = { id: string; username: string; displayName: string; avatarUrl: string | null };
/** A member and their cursor and laser colour in the room. */
export type Member = Person & { color: string };

/** A row of the room list. */
export type RoomSummary = {
  id: string;
  name: string;
  owner: Person;
  isOwner: boolean;
  memberCount: number;
  activityAt: string;
};

/** One room as its members see it. Owner-only fields are null for everyone else. */
export type RoomDetail = RoomSummary & {
  membersCanEdit: boolean;
  /** Can this user change the board right now. */
  canEdit: boolean;
  members: Member[];
  banned: Person[] | null;
  inviteToken: string | null;
  /** The presentation link's secret (owner only; always set for them, as the presentation is always on). */
  presentToken: string | null;
  cursorFadeSec: number;
  frameEveryone: boolean;
};
