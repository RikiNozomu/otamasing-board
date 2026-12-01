/**
 * Racecourses for the board, built by otamasing-broadcast-intro's scripts/venues/build_venue.py (track shapes
 * © OpenStreetMap contributors, ODbL; course facts from JRA / keiba.go.jp), with the height profiles dropped: the
 * intro's venues, plus the ones in scripts/venues/board_venues.py here. All in metres, x east and y north. Distances along a track are official metres
 * from the winning post in running order (0 ≤ s < length); the drawn line can be a little shorter, so a distance is
 * placed by its share of the lap.
 */
import venues from "./venues.json" with { type: "json" };

export type Surface = "Turf" | "Dirt";
export type Point = [number, number];
export interface Chute {
  /** Where the chute runs into the loop, and its official length. */
  join: number;
  length: number;
  /** Its centre line, from the far end to the loop. */
  line: Point[];
  /** Race distances that start at the far end whatever the arithmetic says (Morioka's mile). */
  distances?: number[];
}
export interface Track {
  id: string;
  label: string;
  surface: Surface;
  length: number;
  homestretch: number;
  /** The running line: a closed loop in running order, from the post. */
  line: Point[];
  chute?: Chute;
  /** Distances run on this track, to pick it over another of the same surface (inner or outer course). */
  distances?: number[];
}
export interface Venue {
  id: string;
  name: string;
  org: "JRA" | "NAR";
  direction: "right" | "left";
  /** Every track edge around the venue, drawn as thin lines. */
  outline: Point[][];
  tracks: Track[];
}

export const VENUES = venues as Venue[];
export const venueById = (id: string) => VENUES.find((v) => v.id === id);

/**
 * Track widths in metres. JRA: the A course from jra.go.jp's course pages, the middle of the range where one is given
 * (Tokyo turf 31–41 m → 36). NAR: Japanese Wikipedia. Sonoda and Mombetsu's main track have no published figure and
 * use the surface's default.
 */
const TRACK_WIDTH: Record<string, number> = {
  "tokyo/turf": 36, "tokyo/dirt": 25,
  "nakayama/turf-inner": 26, "nakayama/turf-outer": 28, "nakayama/dirt": 22.5,
  "kyoto/turf-inner": 32.5, "kyoto/turf-outer": 31, "kyoto/dirt": 25,
  "hanshin/turf-inner": 26, "hanshin/turf-outer": 26.5, "hanshin/dirt": 23.5,
  "chukyo/turf": 29, "chukyo/dirt": 25,
  "niigata/turf-inner": 25, "niigata/turf-outer": 25, "niigata/dirt": 20,
  "fukushima/turf": 26, "fukushima/dirt": 22.5,
  "kokura/turf": 30, "kokura/dirt": 24,
  "sapporo/turf": 26, "sapporo/dirt": 20,
  "hakodate/turf": 29, "hakodate/dirt": 20,
  "ohi/outer": 25, "ohi/inner": 25,
  "funabashi/outer": 25, "funabashi/inner": 20,
  "kawasaki/dirt": 25, "urawa/dirt": 20, "kanazawa/dirt": 20, "kochi/dirt": 24.5, "saga/dirt": 24,
  "morioka/dirt": 25, "morioka/turf": 25,
};
const DEFAULT_WIDTH: Record<Surface, number> = { Turf: 20, Dirt: 16 };
export const trackWidth = (venue: Venue, track: Track) => TRACK_WIDTH[`${venue.id}/${track.id}`] ?? DEFAULT_WIDTH[track.surface];

const ALIASES: Record<string, string> = { oi: "ohi", tck: "ohi", tokyocitykeiba: "ohi" };
/** The venue a race file names ("Tokyo", "Oi", "Kyoto Racecourse"), if the board has it. */
export function venueByName(name: string) {
  const key = name.toLowerCase().replace(/racecourse|[^a-z]/g, "");
  const id = ALIASES[key] ?? key;
  return VENUES.find((v) => v.id === id || v.name.toLowerCase().replace(/[^a-z]/g, "") === id);
}

/** The track a race of this surface and distance runs on (inner or outer course). */
export function trackFor(venue: Venue, surface: Surface, distance: number): Track | undefined {
  const same = venue.tracks.filter((t) => t.surface === surface);
  return same.find((t) => t.distances?.includes(distance)) ?? same[0];
}

/** Distances graded (G1–G3) and Jpn races are run over, per venue and surface, offered first in the picker. */
export const GRADED_DISTANCES: Record<string, Partial<Record<Surface, number[]>>> = {
  tokyo: { Turf: [1400, 1600, 1800, 2000, 2400, 2500, 3400], Dirt: [1400, 1600] },
  nakayama: { Turf: [1200, 1600, 1800, 2000, 2200, 2500, 3600], Dirt: [1200, 1800] },
  kyoto: { Turf: [1200, 1400, 1600, 1800, 2000, 2200, 2400, 3000, 3200], Dirt: [1200, 1800, 1900] },
  hanshin: { Turf: [1200, 1400, 1600, 1800, 2000, 2200, 2400, 3000], Dirt: [1400, 1800, 2000] },
  chukyo: { Turf: [1200, 1400, 1600, 2000, 2200], Dirt: [1200, 1400, 1800, 1900] },
  ohi: { Dirt: [1200, 1800, 2000] },
  kawasaki: { Dirt: [1400, 1600, 2100] },
  funabashi: { Dirt: [1600, 1800, 2400] },
  urawa: { Dirt: [1400, 2000] },
  morioka: { Dirt: [1200, 1600, 1800, 2000] },
  kanazawa: { Dirt: [1400, 2100] },
  sapporo: { Turf: [1200, 1800, 2000], Dirt: [1700] },
  hakodate: { Turf: [1200, 2000] },
  fukushima: { Turf: [1800, 2000] },
  niigata: { Turf: [1600, 2000], Dirt: [1800] },
  kokura: { Turf: [1200, 1800, 2000] },
  sonoda: { Dirt: [1400, 1870] },
  kochi: { Dirt: [1400] },
  saga: { Dirt: [1400, 1800, 2000] },
  mombetsu: { Dirt: [1200, 1800, 2000] },
};

export interface RacePreset {
  name: string;
  venue: string;
  surface: Surface;
  distance: number;
}
/** The G1 and JpnI races at these venues, in calendar order. */
export const RACE_PRESETS: RacePreset[] = [
  { name: "February Stakes", venue: "tokyo", surface: "Dirt", distance: 1600 },
  { name: "Kawasaki Kinen", venue: "kawasaki", surface: "Dirt", distance: 2100 },
  { name: "Takamatsunomiya Kinen", venue: "chukyo", surface: "Turf", distance: 1200 },
  { name: "Osaka Hai", venue: "hanshin", surface: "Turf", distance: 2000 },
  { name: "Oka Sho", venue: "hanshin", surface: "Turf", distance: 1600 },
  { name: "Satsuki Sho", venue: "nakayama", surface: "Turf", distance: 2000 },
  { name: "Tenno Sho (Spring)", venue: "kyoto", surface: "Turf", distance: 3200 },
  { name: "Kashiwa Kinen", venue: "funabashi", surface: "Dirt", distance: 1600 },
  { name: "NHK Mile Cup", venue: "tokyo", surface: "Turf", distance: 1600 },
  { name: "Victoria Mile", venue: "tokyo", surface: "Turf", distance: 1600 },
  { name: "Yushun Himba (Oaks)", venue: "tokyo", surface: "Turf", distance: 2400 },
  { name: "Tokyo Yushun (Derby)", venue: "tokyo", surface: "Turf", distance: 2400 },
  { name: "Yasuda Kinen", venue: "tokyo", surface: "Turf", distance: 1600 },
  { name: "Tokyo Derby", venue: "ohi", surface: "Dirt", distance: 2000 },
  { name: "Haneda Hai", venue: "ohi", surface: "Dirt", distance: 1800 },
  { name: "Teio Sho", venue: "ohi", surface: "Dirt", distance: 2000 },
  { name: "Takarazuka Kinen", venue: "hanshin", surface: "Turf", distance: 2200 },
  { name: "Japan Dirt Classic", venue: "ohi", surface: "Dirt", distance: 2000 },
  { name: "Sprinters Stakes", venue: "nakayama", surface: "Turf", distance: 1200 },
  { name: "Mile Championship Nambu Hai", venue: "morioka", surface: "Dirt", distance: 1600 },
  { name: "Shuka Sho", venue: "kyoto", surface: "Turf", distance: 2000 },
  { name: "Kikuka Sho", venue: "kyoto", surface: "Turf", distance: 3000 },
  { name: "Tenno Sho (Autumn)", venue: "tokyo", surface: "Turf", distance: 2000 },
  { name: "Queen Elizabeth II Cup", venue: "kyoto", surface: "Turf", distance: 2200 },
  { name: "Mile Championship", venue: "kyoto", surface: "Turf", distance: 1600 },
  { name: "Japan Cup", venue: "tokyo", surface: "Turf", distance: 2400 },
  { name: "Champions Cup", venue: "chukyo", surface: "Dirt", distance: 1800 },
  { name: "Zen-Nippon Nisai Yushun", venue: "kawasaki", surface: "Dirt", distance: 1600 },
  { name: "Hanshin Juvenile Fillies", venue: "hanshin", surface: "Turf", distance: 1600 },
  { name: "Asahi Hai Futurity Stakes", venue: "hanshin", surface: "Turf", distance: 1600 },
  { name: "Arima Kinen", venue: "nakayama", surface: "Turf", distance: 2500 },
  { name: "Tokyo Daishoten", venue: "ohi", surface: "Dirt", distance: 2000 },
  { name: "Hopeful Stakes", venue: "nakayama", surface: "Turf", distance: 2000 },
];

/** `s` on the loop (0 ≤ s < length). */
export const wrap = (s: number, length: number) => ((s % length) + length) % length;

/** Metres a race runs on the chute before it reaches the loop (0 when it starts on the loop). */
export function chuteRun(track: Pick<Track, "length" | "chute">, distance: number): number {
  const c = track.chute;
  if (c?.distances?.includes(distance)) return Math.max(0, distance - (track.length - c.join));
  if (!c) return 0;
  const back = c.join - wrap(-distance, track.length);
  return back > 0 && back <= c.length * 1.05 ? back : 0;
}

/** The race's path on the loop in running order, as [from, to] pieces inside 0..length (laps and all). */
export function racePieces(track: Pick<Track, "length" | "chute">, distance: number): [number, number][] {
  const L = track.length;
  let left = distance - chuteRun(track, distance);
  let s = wrap(-left, L);
  const out: [number, number][] = [];
  while (left > 1e-6) {
    const go = Math.min(L - s, left);
    out.push([s, s + go]);
    left -= go;
    s = wrap(s + go, L);
  }
  return out;
}

/** A point on a line with the direction of travel there (unit vector). */
export interface Spot {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/** Cumulative drawn lengths of a polyline. */
function lengths(line: Point[]) {
  const at = [0];
  for (let i = 1; i < line.length; i++) at.push(at[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  return at;
}

/** The point `d` drawn metres along a polyline. */
function along(line: Point[], at: number[], d: number): Spot {
  let i = 1;
  while (i < line.length - 1 && at[i]! < d) i++;
  const [a, b] = [line[i - 1]!, line[i]!];
  const seg = at[i]! - at[i - 1]! || 1;
  const t = Math.min(1, Math.max(0, (d - at[i - 1]!) / seg));
  return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / seg, dy: (b[1] - a[1]) / seg };
}

const closed = (line: Point[]): Point[] => {
  const [f, l] = [line[0]!, line[line.length - 1]!];
  return f[0] === l[0] && f[1] === l[1] ? line : [...line, f];
};

/** Where things are on a race of `distance` over `track`: its path, start, post and a mark every `every` metres. */
export function raceLayout(track: Track, distance: number, every = 200) {
  const loop = closed(track.line);
  const at = lengths(loop);
  const scale = at[at.length - 1]! / track.length;
  const onLoop = (s: number) => along(loop, at, wrap(s, track.length) * scale);

  const chute = track.chute;
  const cAt = chute ? lengths(chute.line) : [];
  const cLen = cAt[cAt.length - 1] ?? 0;
  /** `m` official metres up the chute from where it joins the loop. */
  const onChute = (m: number) => along(chute!.line, cAt, cLen - (m * cLen) / chute!.length);

  const run = chuteRun(track, distance);
  const path: Point[][] = [];
  if (run > 0) {
    const from = onChute(run);
    const d0 = cLen - (run * cLen) / chute!.length;
    path.push([[from.x, from.y], ...chute!.line.filter((_, i) => cAt[i]! > d0)]);
  }
  for (const [a, b] of racePieces(track, distance)) {
    const [pa, pb] = [onLoop(a), along(loop, at, b * scale)];
    path.push([[pa.x, pa.y], ...loop.filter((_, i) => at[i]! > a * scale && at[i]! < b * scale), [pb.x, pb.y]]);
  }

  const loopRun = distance - run;
  const spotAt = (remaining: number) => (remaining <= loopRun ? onLoop(-remaining) : onChute(remaining - loopRun));
  const marks: { remaining: number; spot: Spot }[] = [];
  for (let r = every; r < distance; r += every) marks.push({ remaining: r, spot: spotAt(r) });
  return { path, start: spotAt(distance), post: onLoop(0), marks };
}

/** The box around everything drawn for a venue. */
export function venueBounds(venue: Venue) {
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  const lines = [...venue.outline, ...venue.tracks.flatMap((t) => [t.line, ...(t.chute ? [t.chute.line] : [])])];
  for (const line of lines)
    for (const [x, y] of line) {
      [minX, minY, maxX, maxY] = [Math.min(minX, x), Math.min(minY, y), Math.max(maxX, x), Math.max(maxY, y)];
    }
  return { minX, minY, maxX, maxY };
}
