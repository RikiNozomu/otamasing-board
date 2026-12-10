import { describe, expect, it } from "vitest";
import { chuteFor, LABEL_ROOM, markLabels, RACE_PRESETS, raceLayout, trackFor, trackWidth, venueById, venueByName, VENUES } from "./courses.js";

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
    expect(venueByName("Nowhere Downs")).toBeUndefined();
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
    expect(venueByName("Sha Tin")!.id).toBe("sha-tin"); // Hong Kong, as the HKJC race card writes it
    expect(trackFor(venueByName("Sha Tin")!, "Turf", 2400)!.id).toBe("turf");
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

  it("never puts two distance labels on top of each other, even on races over more than a lap", () => {
    const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
    for (const v of VENUES)
      for (const t of v.tracks)
        for (const d of t.distances ?? []) {
          const layout = raceLayout(t, d);
          const labels = markLabels(layout);
          for (const [i, l] of labels.entries()) {
            expect(gap(l.spot, layout.start), `${v.id} ${t.id} ${d} ${l.text}`).toBeGreaterThanOrEqual(LABEL_ROOM.start);
            expect(gap(l.spot, layout.post), `${v.id} ${t.id} ${d} ${l.text}`).toBeGreaterThanOrEqual(LABEL_ROOM.post);
            for (const o of labels.slice(i + 1)) expect(gap(l.spot, o.spot), `${v.id} ${t.id} ${d} ${l.text}/${o.text}`).toBeGreaterThanOrEqual(LABEL_ROOM.mark);
          }
        }
    // Kanazawa 2000 starts on the 800 m mark, and its 1400 m mark is the 200 m one a lap earlier.
    const kanazawa = markLabels(raceLayout(venueById("kanazawa")!.tracks[0]!, 2000)).map((l) => l.text);
    expect(kanazawa).not.toContain("800");
    expect(kanazawa).toContain("200 · 1400");
  });

  it("starts Tokyo's mile up the back-straight chute", () => {
    const t = trackFor(venueById("tokyo")!, "Turf", 1600)!;
    const { path, start } = raceLayout(t, 1600);
    expect(path).toHaveLength(2); // the chute, then the loop to the post
    expect(path[0]![0]).toEqual([start.x, start.y]);
  });

  it("starts each Tokyo race where the course map does", () => {
    const tokyo = venueById("tokyo")!;
    const turf = trackFor(tokyo, "Turf", 2000)!;
    const dirt = trackFor(tokyo, "Dirt", 1600)!;
    const far = (t: typeof turf, d: number) => chuteFor(t, d)?.chute.line[0];
    expect(far(turf, 1800)).toEqual([-401.8, -79.8]); // the diagonal out of the 2nd-corner pocket
    expect(far(turf, 2000)).toEqual([-388, 92]); // the 1st-corner pocket
    expect(far(turf, 1600)![1]).toBeCloseTo(-185, -1); // straight on from the back straight
    expect(chuteFor(turf, 1400)).toBeUndefined(); // on the back straight itself
    expect(raceLayout(dirt, 1600).start.y).toBeCloseTo(-155, -1); // in line with the dirt back straight
    expect(chuteFor(dirt, 1600)!.chute.surface).toBe("Turf");
  });

  it("offers every preset among its venue's races, and each race starts at most a pocket's length off the loop", () => {
    for (const p of RACE_PRESETS) expect(trackFor(venueById(p.venue)!, p.surface, p.distance)!.distances, p.name).toContain(p.distance);
    for (const v of VENUES)
      for (const t of v.tracks) {
        expect(t.distances?.length, `${v.id} ${t.id}`).toBeGreaterThan(0);
        for (const d of t.distances!) {
          const c = chuteFor(t, d);
          if (c) expect(c.run, `${v.id} ${t.id} ${d}`).toBeLessThanOrEqual(c.chute.length + 1);
          const { path } = raceLayout(t, d);
          const drawn = pathLength(path);
          // Oi's inner loop sits a gap inside the outer one (Nopphorn), so it draws a little short.
          expect(drawn / d, `${v.id} ${t.id} ${d}`).toBeGreaterThan(v.id === "ohi" && t.id === "inner" ? 0.8 : 0.85);
          expect(drawn / d, `${v.id} ${t.id} ${d}`).toBeLessThan(1.1);
        }
      }
  });
});
