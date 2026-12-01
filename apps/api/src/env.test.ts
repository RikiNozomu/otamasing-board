import { describe, expect, it } from "vitest";
import { loadEnv } from "./env.js";

describe("loadEnv", () => {
  it("fills the defaults", () => {
    const env = loadEnv({ DATABASE_URL: "postgresql://x", REDIS_URL: "redis://x" });
    expect(env).toMatchObject({ PORT: 3000, HOST: "::" });
  });

  it("names every missing variable", () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL.*REDIS_URL/);
  });
});
