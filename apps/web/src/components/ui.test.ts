import { describe, expect, it } from "vitest";
import { initial } from "./ui";

describe("initial", () => {
  it.each([
    ["โค้ชสนทนา", "ค้"],
    ["นพ", "น"],
    ["admin", "A"],
    ["  ", "?"],
  ])("%j → %j", (name, want) => expect(initial(name)).toBe(want));
});
