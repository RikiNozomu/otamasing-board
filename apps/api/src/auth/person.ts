import type { User } from "@board/db/client";
import type { Person } from "@board/shared/rooms";

/** Another user as the browser sees them (no role, no picture bytes). */
export function toPerson(user: Pick<User, "id" | "username" | "displayName" | "avatarAt">): Person {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarAt ? `/api/users/${user.id}/avatar?v=${user.avatarAt.getTime()}` : null,
  };
}
