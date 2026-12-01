import type { User } from "@board/db/client";
import type { Me } from "@board/shared/auth";

/** A user as the browser sees them. The avatar URL changes with each upload, so it can be cached for good. */
export function toMe(user: User): Me {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    avatarUrl: user.avatarAt ? `/api/users/${user.id}/avatar?v=${user.avatarAt.getTime()}` : null,
  };
}
