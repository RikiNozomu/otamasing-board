import { z } from "zod";
import { username } from "./auth.js";

export const roomName = z.string().trim().min(1, "ใส่ชื่อห้อง").max(60, "ชื่อห้องยาวได้ไม่เกิน 60 ตัว");

export const createRoomBody = z.object({ name: roomName });
/** What the owner can change. Every field is optional; send only what changed. */
export const updateRoomBody = z
  .object({ name: roomName, membersCanEdit: z.boolean(), cursorFadeSec: z.number().int().min(3).max(5), frameEveryone: z.boolean() })
  .partial();
export const inviteBody = z.object({ username });

export type Person = { id: string; username: string; displayName: string; avatarUrl: string | null };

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
  members: Person[];
  banned: Person[] | null;
  inviteToken: string | null;
  /** The presentation link's secret (owner only); null when presentation is off. */
  presentToken: string | null;
  cursorFadeSec: number;
  frameEveryone: boolean;
};
