/** Every api route lives under this prefix, so the same origin can also serve the web app and socket.io. */
export const API_PREFIX = "api";

/** GET /api/health: the app is up and can reach Postgres and Redis. */
export type Health = { status: "ok"; postgres: "ok"; redis: "ok" };
