import { describe, expect, it } from "vitest";
import { RACE_PRESETS, raceLayout, trackFor, trackWidth, venueById, venueByName, VENUES } from "./courses.js";

const pathLength = (path: [number, number][][]) =>
  path.reduce((t, line) => t + line.slice(1).reduce((u, p, i) => u + Math.hypot(p[0] - line[i]![0], p[1] - line[i]![1]), 0), 0);

describe("courses", () => {
  it("has every preset's venue and track", () => {
    for (const p of RACE_PRESETS) expect(trackFor(venueById(p.venue)!, p.surface, p.distance), p.name).toBeDefined();
  });

  it("finds a venue by the name a race file gives", () => {
    expect(venueByName("Tokyo")?.id).toBe("tokyo");
    expect(venueByName("Oi")?.id).toBe("ohi");
    expect(venueByName("Kyoto Racecourse")?.id).toBe("kyoto");
    expect(venueByName("Sha Tin")).toBeUndefined();
  });
  it("knows each track's real width, with a default where none is published", () => {
    const kyoto = venueById("kyoto")!;
    expect(trackWidth(kyoto, kyoto.tracks.find((t) => t.id === "turf-outer")!)).toBe(31);
    const sonoda = venueById("sonoda")!;
    expect(trackWidth(sonoda, sonoda.tracks[0]!)).toBe(16);
  });
  it("picks the inner or outer course by distance", () => {
    expect(trackFor(venueById("nakayama")!, "Turf", 2500)!.id).toBe("turf-inner"); // Arima Kinen
    expect(trackFor(venueById("hanshin")!, "Turf", 1600)!.id).toBe("turf-outer"); // Oka Sho
  });

  it("draws a race path as long as the race, with a mark every 200 m", () => {
    for (const v of VENUES)
      for (const t of v.tracks)
        for (const d of [1200, 1600, 2000, 2400]) {
          const { path, marks } = raceLayout(t, d);
          const scale = pathLength([[...t.line, t.line[0]!]]) / t.length; // drawn metres per official metre (the loop closes)
          expect(pathLength(path) / (d * scale), `${v.id} ${t.id} ${d}`).toBeCloseTo(1, 1);
          expect(marks.map((m) => m.remaining)).toEqual(Array.from({ length: Math.ceil(d / 200) - 1 }, (_, i) => (i + 1) * 200));
        }
  });

  it("starts Tokyo's mile up the back-straight chute", () => {
    const t = trackFor(venueById("tokyo")!, "Turf", 1600)!;
    const { path, start } = raceLayout(t, 1600);
    expect(path).toHaveLength(2); // the chute, then the loop to the post
    expect(path[0]![0]).toEqual([start.x, start.y]);
  });
});
