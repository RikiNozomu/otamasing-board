import { z } from "zod";

/** The cookie that holds a signed-in browser's session token. */
export const SESSION_COOKIE = "board_session";
/** Sessions last 30 days from sign-in. */
export const SESSION_DAYS = 30;

export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,20}$/, "ชื่อผู้ใช้ต้องเป็น a-z, 0-9 หรือ _ ยาว 3–20 ตัว");
export const password = z.string().min(8, "รหัสผ่านต้องยาวอย่างน้อย 8 ตัว").max(200, "รหัสผ่านยาวเกินไป");
export const displayName = z.string().trim().min(1, "ใส่ชื่อที่แสดง").max(40, "ชื่อที่แสดงยาวได้ไม่เกิน 40 ตัว");

export const registerBody = z.object({ username, password, displayName });
export const loginBody = z.object({ username: z.string().trim().toLowerCase(), password: z.string() });
export const profileBody = z.object({ displayName });
export const passwordBody = z.object({ current: z.string(), next: password });

/** The largest profile picture the api accepts (the browser shrinks it to 256×256 WebP first). */
export const AVATAR_MAX_BYTES = 200_000;

/** The signed-in user, as GET /api/me returns it. `avatarUrl` is null when no picture is set. */
export type Me = {
  id: string;
  username: string;
  displayName: string;
  role: "USER" | "ADMIN";
  avatarUrl: string | null;
};

/** The body of every error the api answers with. */
export type ApiErrorBody = { message: string };
