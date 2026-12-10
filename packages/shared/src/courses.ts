/**
 * Racecourses for the board, built by otamasing-broadcast-intro's scripts/venues/build_venue.py (track shapes
 * © OpenStreetMap contributors, ODbL; course facts from JRA / keiba.go.jp), with the height profiles dropped: the
 * intro's venues, plus the ones in scripts/venues/board_venues.py here. All in metres, x east and y north. Distances along a track are official metres
 * from the winning post in running order (0 ≤ s < length); the drawn line can be a little shorter, so a distance is
 * placed by its share of the lap. Tokyo's chutes are drawn by hand over its OSM pockets to match netkeiba's course
 * maps (en.netkeiba.com/race/special.html?id=0019); keep them when rebuilding.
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
  /** The race distances that start up it (from the course maps on japanracing.jp). */
  distances: number[];
  /** What it is laid with, when not the track's surface (Tokyo's dirt mile starts on the turf). */
  surface?: Surface;
}
export interface Track {
  id: string;
  label: string;
  surface: Surface;
  length: number;
  homestretch: number;
  /** The running line: a closed loop in running order, from the post. */
  line: Point[];
  chutes?: Chute[];
  /** The distances raced on this track, from the venue's course map on japanracing.jp; the picker offers these. */
  distances?: number[];
}
export interface Venue {
  id: string;
  name: string;
  org: "JRA" | "NAR" | "HKJC";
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
  "funabashi/outer": 25, "funabashi/inner": 24, // the inner loop runs 24 m inside the outer on one wide track, so the bands meet
  "kawasaki/dirt": 25, "urawa/dirt": 20, "kanazawa/dirt": 20, "kochi/dirt": 24.5, "saga/dirt": 24,
  "morioka/dirt": 25, "morioka/turf": 25,
  "sha-tin/turf": 30.5, "sha-tin/awt": 22.8, // HKJC
};
const DEFAULT_WIDTH: Record<Surface, number> = { Turf: 20, Dirt: 16 };
export const trackWidth = (venue: Venue, track: Track) => TRACK_WIDTH[`${venue.id}/${track.id}`] ?? DEFAULT_WIDTH[track.surface];
/** Where turf and dirt cross, the surface that is drawn there (Nopphorn); other venues show the race's own surface. */
export const SURFACE_ON_TOP: Record<string, Surface> = {
  chukyo: "Dirt", fukushima: "Dirt", kyoto: "Dirt", nakayama: "Dirt", tokyo: "Dirt", hanshin: "Turf",
};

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

export interface RacePreset {
  name: string;
  venue: string;
  surface: Surface;
  distance: number;
}
/** The G1 and JpnI races at these venues (and the Hong Kong International Races), in calendar order. */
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
  { name: "Hong Kong Vase", venue: "sha-tin", surface: "Turf", distance: 2400 },
  { name: "Hong Kong Sprint", venue: "sha-tin", surface: "Turf", distance: 1200 },
  { name: "Hong Kong Mile", venue: "sha-tin", surface: "Turf", distance: 1600 },
  { name: "Hong Kong Cup", venue: "sha-tin", surface: "Turf", distance: 2000 },
  { name: "Asahi Hai Futurity Stakes", venue: "hanshin", surface: "Turf", distance: 1600 },
  { name: "Arima Kinen", venue: "nakayama", surface: "Turf", distance: 2500 },
  { name: "Tokyo Daishoten", venue: "ohi", surface: "Dirt", distance: 2000 },
  { name: "Hopeful Stakes", venue: "nakayama", surface: "Turf", distance: 2000 },
];

/** `s` on the loop (0 ≤ s < length). */
export const wrap = (s: number, length: number) => ((s % length) + length) % length;

/** The chute a race starts up, and the metres it runs there before it reaches the loop. */
export function chuteFor(track: Pick<Track, "length" | "chutes">, distance: number): { chute: Chute; run: number } | undefined {
  const chute = track.chutes?.find((c) => c.distances.includes(distance));
  const run = chute && wrap(distance - track.length + chute.join, track.length);
  return chute && run ? { chute, run } : undefined;
}

/** The race's path on the loop in running order, as [from, to] pieces inside 0..length (laps and all). */
export function racePieces(track: Pick<Track, "length" | "chutes">, distance: number): [number, number][] {
  const L = track.length;
  let left = distance - (chuteFor(track, distance)?.run ?? 0);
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

/** The spot `s` official metres round a track's loop from the post (negative = before it). */
export function loopSpot(track: Track, s: number) {
  const loop = closed(track.line);
  const at = lengths(loop);
  return along(loop, at, (wrap(s, track.length) * at[at.length - 1]!) / track.length);
}

/** Where things are on a race of `distance` over `track`: its path, start, post, a mark every `every` metres, and the spot any metres from the post. */
export function raceLayout(track: Track, distance: number, every = 200) {
  const loop = closed(track.line);
  const at = lengths(loop);
  const scale = at[at.length - 1]! / track.length;
  const onLoop = (s: number) => loopSpot(track, s);

  const { chute, run = 0 } = chuteFor(track, distance) ?? {};
  const cAt = chute ? lengths(chute.line) : [];
  const cLen = cAt[cAt.length - 1] ?? 0;
  /** `m` official metres up the chute from where it joins the loop. */
  const onChute = (m: number) => along(chute!.line, cAt, cLen - (m * cLen) / chute!.length);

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
  return { path, start: spotAt(distance), post: onLoop(0), marks, spotAt };
}

/** Metres round a start or post label, and across a distance mark's label, that another label would run into. */
export const LABEL_ROOM = { start: 35, post: 20, mark: 14 };

/**
 * One label per spot for a race's distance marks. A race over more than a lap passes some spots twice (Kanazawa 2000 starts
 * where the 800 m mark is): a mark that close to the start or the post leaves the label to it, and marks on one spot share theirs.
 */
export function markLabels({ start, post, marks }: ReturnType<typeof raceLayout>) {
  const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
  const out: { spot: Spot; text: string }[] = [];
  for (const { remaining, spot } of marks) {
    if (gap(spot, start) < LABEL_ROOM.start || gap(spot, post) < LABEL_ROOM.post) continue;
    const same = out.find((o) => gap(o.spot, spot) < LABEL_ROOM.mark);
    if (same) same.text += ` · ${remaining}`;
    else out.push({ spot, text: String(remaining) });
  }
  return out;
}
