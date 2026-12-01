import { describe, expect, it } from "vitest";
import { Pending } from "./pending";

describe("Pending", () => {
  it("skips remote edits to a record until our own edit to it is echoed", () => {
    const p = new Pending();
    const one = p.sent(["shape:a"]);
    expect(p.accepts("shape:a")).toBe(false);
    expect(p.accepts("shape:b")).toBe(true);
    p.echoed(one, ["shape:a"]);
    expect(p.accepts("shape:a")).toBe(true);
  });

  it("waits for the latest of several edits to the same record", () => {
    const p = new Pending();
    const one = p.sent(["shape:a"]);
    const two = p.sent(["shape:a"]);
    p.echoed(one, ["shape:a"]);
    expect(p.accepts("shape:a")).toBe(false);
    p.echoed(two, ["shape:a"]);
    expect(p.accepts("shape:a")).toBe(true);
  });

  it("forgets everything on clear", () => {
    const p = new Pending();
    p.sent(["shape:a"]);
    p.clear();
    expect(p.accepts("shape:a")).toBe(true);
  });
});
