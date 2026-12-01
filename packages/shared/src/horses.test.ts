import { describe, expect, it } from "vitest";
import { bracket, compactFile, schemeColors } from "./horses.js";

describe("horses", () => {
  it("puts extra runners in the last JRA brackets first", () => {
    expect([1, 7, 8, 9].map((n) => bracket(n, 9))).toEqual([1, 7, 8, 8]);
    expect([1, 2, 3, 16, 17, 18].map((n) => bracket(n, 18))).toEqual([1, 1, 2, 8, 8, 8]);
  });

  it("colours a number by the page's scheme", () => {
    expect(schemeColors("jp", 3, 18)).toMatchObject({ bg: "#000000", fg: "#FFFFFF" }); // 3 of 18 is in bracket 2
    expect(schemeColors("us", 1, 10)).toMatchObject({ bg: "#E23419", fg: "#FFFFFF" });
    expect(schemeColors("uk", 5, 10)).toEqual({ bg: "#0B0069", fg: "#FFFFFF", edge: "#FFFFFF" });
  });

  it("reads a compact race file and ignores what the board does not use", () => {
    const file = compactFile.parse({
      version: 1,
      races: [
        {
          id: "japan-cup-2026",
          name: "Japan Cup",
          course: "Tokyo",
          surface: "Turf",
          distanceM: 2400,
          style: { numberScheme: "jra" },
          runners: [{ number: 1, name: "Urban Chic", jockey: "Alexis Pouchin", horseCountry: "jp", jockeyCountry: "FR", weight: 58 }],
        },
      ],
      horses: [],
    });
    expect(file.races[0]).toEqual({
      name: "Japan Cup",
      course: "Tokyo",
      surface: "Turf",
      distanceM: 2400,
      runners: [{ number: 1, name: "Urban Chic", jockey: "Alexis Pouchin", horseCountry: "JP", jockeyCountry: "FR" }],
    });
    expect(compactFile.safeParse({ races: [] }).success).toBe(false);
  });
});
