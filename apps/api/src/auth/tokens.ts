import { createHash, randomBytes } from "node:crypto";

/** A new session token: 32 random bytes, sent to the browser and never stored as is. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Sessions are stored by hash so a database leak cannot be replayed as cookies. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
