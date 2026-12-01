const KEY = "board:last-room";

/** The room this browser last worked in (localStorage; may be unavailable in private windows). */
export const lastRoom = {
  get(): string | null {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set(id: string) {
    try {
      localStorage.setItem(KEY, id);
    } catch {
      /* private window: fall back to the latest room */
    }
  },
  clear() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* nothing stored */
    }
  },
};
