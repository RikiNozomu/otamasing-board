import { z } from "zod";
import { password } from "./auth.js";
import type { Person } from "./rooms.js";

export const resetPasswordBody = z.object({ password });
export const suspendBody = z.object({ suspended: z.boolean() });

/** A row of the admin's user list. */
export type AdminUser = Person & { role: "USER" | "ADMIN"; suspended: boolean; createdAt: string; rooms: number };

/** A row of the admin's room list. `unsaved`: edits sit in Redis waiting for the next flush. */
export type AdminRoom = {
  id: string;
  name: string;
  owner: Person;
  memberCount: number;
  activityAt: string;
  online: number;
  flushedAt: string | null;
  unsaved: boolean;
};

/** Redis and the flush round. `lastFlushAt` is null until the first round since the api started. */
export type AdminStatus = { redis: boolean; liveBoards: number; unsaved: number; lastFlushAt: string | null; flushEveryMin: number };

/** What the audit log records, in Thai. */
export const AUDIT_ACTIONS = {
  "room.delete": "ลบห้อง",
  "member.invite": "เชิญเข้าห้อง",
  "member.ban": "แบนจากห้อง",
  "member.unban": "ปลดแบน",
  "user.password": "รีเซ็ตรหัสผ่าน",
  "user.suspend": "ระงับบัญชี",
  "user.unsuspend": "ยกเลิกการระงับ",
} as const;
export type AuditAction = keyof typeof AUDIT_ACTIONS;
export type AuditEntry = { id: string; at: string; actor: string; action: AuditAction; target: string };
/** Entries older than this are deleted every night. */
export const AUDIT_DAYS = 30;
