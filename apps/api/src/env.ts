import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  PORT: z.coerce.number().int().nonnegative().default(3000),
  /** "::" takes IPv4 and IPv6, which Railway's private network needs. Set 0.0.0.0 where IPv6 is off. */
  HOST: z.string().default("::"),
  /** The built web app (apps/web/dist). Served at / with every unknown path falling back to index.html. */
  WEB_DIST: z.string().optional(),
  /** Session cookies only over HTTPS. Off just for tests that talk plain HTTP to a non-localhost host. */
  COOKIE_SECURE: z.stringbool().default(true),
  /** The built-in admin's password (account `admin`). Set in Railway Variables only. Unset: no built-in admin. */
  ADMIN_PASSWORD: z.preprocess((v) => (v === "" ? undefined : v), z.string().min(8, "must be at least 8 characters").optional()),
});

export type Env = z.infer<typeof schema>;

/** Read and check the environment once at start-up, so a missing variable stops the app with a clear message. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${problems}`);
  }
  return parsed.data;
}

export const ENV = Symbol("ENV");
