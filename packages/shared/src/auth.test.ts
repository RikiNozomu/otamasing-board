import { describe, expect, it } from "vitest";
import { registerBody } from "./auth.js";

describe("registerBody", () => {
  it("lower-cases and trims the username", () => {
    expect(registerBody.parse({ username: " Nop_1 ", password: "12345678", displayName: "นพ" }).username).toBe("nop_1");
  });

  it.each(["ab", "with space", "ไทย", "a".repeat(21)])("rejects the username %j", (u) => {
    expect(registerBody.safeParse({ username: u, password: "12345678", displayName: "x" }).success).toBe(false);
  });

  it("rejects a short password", () => {
    expect(registerBody.safeParse({ username: "nop", password: "1234567", displayName: "x" }).success).toBe(false);
  });
});
