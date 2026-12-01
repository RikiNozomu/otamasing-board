import type { User } from "@board/db/client";
import type { Me } from "@board/shared/auth";
import { toPerson } from "./person.js";

/** The signed-in user as the browser sees them. The avatar URL changes with each upload, so it can be cached for good. */
export function toMe(user: User): Me {
  return { ...toPerson(user), role: user.role };
}
