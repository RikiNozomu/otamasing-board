import {
  chuteFor,
  loopSpot,
  RACE_PRESETS,
  raceLayout,
  type Spot,
  type Surface,
  type Track,
  trackFor,
  type Venue,
  venueById,
  VENUES,
} from "@board/shared/courses";
import { type FormEvent, useState } from "react";
import {
  type Editor,
  Rectangle2d,
  ShapeUtil,
  SVGContainer,
  T,
  type TLShape,
  TldrawUiIcon,
  useEditor,
  useReadonly,
  useValue,
  Vec,
} from "tldraw";
import { Button, Field, Input } from "../components/ui";

declare module "tldraw" {
  interface TLGlobalShapePropsMap {
    /**
     * `track`: the loop picked by hand (a track id); without it the distance picks one. `name`: the race, in the infield. `hide*`:
     * parts switched off. `hideUnused` is no longer used (only the race's own track is drawn) but boards saved with it still load.
     */
    course: {
      venue: string;
      surface: string;
      distance: number;
      track?: string;
      hideUnused?: boolean;
      name?: string;
      hidePath?: boolean;
      hideText?: boolean;
      hideStart?: boolean;
      hidePost?: boolean;
    };
  }
}
export type CourseShape = TLShape<"course">;

/** Pixels per metre on the board: big enough that horse tokens at their real spacing fit across a track. `K` scales lines and labels. */
const SCALE = 8;
const K = SCALE / 2;
export const SURFACE_TH: Record<Surface, string> = { Turf: "หญ้า", Dirt: "ทราย" };
const BAND: Record<Surface, string> = { Turf: "#2E9E5B", Dirt: "#C8A15A" };
/**
 * Page pixels between two stalls at the gate (1.25 m), whatever the horses' size; tracks are drawn at their real width and a
 * field too big for one just runs over its edge. Odd stalls stand `STAGGER` (times the horse size) ahead of even ones.
 */
export const STALL = 10;
export const STAGGER = 11;
/** A horse's disc in page pixels at 1x (to scale). */
export const HORSE_PX = 9;
/** Largest horse size, as a multiple of the to-scale disc. */
export const MAX_HORSE_SIZE = 50;
/** The page's horse size, from its meta: a multiple of the to-scale disc. Default 2x, so numbers are readable. */
export function horseScale(editor: Editor) {
  const v = editor.getCurrentPage().meta.horseSize;
  return typeof v === "number" && v >= 0.5 && v <= MAX_HORSE_SIZE ? v : 2;
}
/** Resize every horse on the page round its own centre, and set the size for new ones. The caller marks the undo step. */
export function setHorseSize(editor: Editor, horseSize: number) {
  const page = editor.getCurrentPage();
  const size = HORSE_PX * horseSize;
  editor.run(
    () => {
      editor.updatePage({ id: page.id, meta: { ...page.meta, horseSize } });
      editor.updateShapes(
        editor
          .getCurrentPageShapes()
          .filter((h) => h.type === "horse")
          .map((h) => ({ id: h.id, type: "horse" as const, x: h.x + (h.props.size - size) / 2, y: h.y + (h.props.size - size) / 2, props: { size } })),
      );
    },
    { ignoreShapeLock: true },
  );
}

/** The band's width in metres: four horses abreast at TV_HORSES times to scale, whatever the real track's width. */
const TV_BAND = 46;
const TV_HORSES = 10;
const NAVY = "#0A056B";
const YELLOW = "#FFED0D";
const FONT = "'Otamasing Display', 'Arial Narrow', sans-serif";

/** The middle of a track's loop. */
const middle = (track: Track) => track.line.reduce(([sx, sy], [x, y]) => [sx + x / track.line.length, sy + y / track.line.length], [0, 0]) as [number, number];

/** The unit vector across the track at `s`, pointing out of the loop. */
function outward(s: Spot, mid: [number, number]): [number, number] {
  const [nx, ny] = [-s.dy, s.dx];
  return nx * (s.x - mid[0]) + ny * (s.y - mid[1]) < 0 ? [-nx, -ny] : [nx, ny];
}

/** The loop a course runs on: the one picked by hand, else the one its distance is run on. */
function courseTrack(venue: Venue, p: CourseShape["props"]) {
  return venue.tracks.find((t) => t.id === p.track && t.surface === p.surface) ?? trackFor(venue, p.surface as Surface, p.distance);
}
/** "วงใน" / "วงนอก" for a venue's two loops of one surface; empty when the surface has only one. */
function loopName(venue: Venue, t: Track) {
  if (venue.tracks.filter((o) => o.surface === t.surface).length < 2) return "";
  return t.id.endsWith("inner") ? "วงใน" : t.id.endsWith("outer") ? "วงนอก" : t.label;
}

/**
 * Where a course's metres land on the page: turned so the race's home straight lies flat along the bottom, x right, y down, the
 * tracks' box starting at the margin. Undefined for an unknown venue.
 */
function frameOf(p: CourseShape["props"]) {
  const venue = venueById(p.venue);
  if (!venue) return;
  const track = courseTrack(venue, p);
  if (!track) return;
  // Lay the home straight flat across the page, the infield above it, so the finish runs along the bottom.
  const [a, b] = [loopSpot(track, -track.homestretch), loopSpot(track, 0)];
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const [nx, ny] = outward({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dx: (b.x - a.x) / len, dy: (b.y - a.y) / len }, middle(track));
  const turn = -Math.PI / 2 - Math.atan2(ny, nx);
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const rot = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c];
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  const margin = (TV_BAND / 2) * SCALE + 40 * K;
  const lines = [track.line, chuteFor(track, p.distance)?.chute.line ?? []];
  for (const [x, y] of lines.flat().map(([x, y]) => rot(x, y)))
    [minX, minY, maxX, maxY] = [Math.min(minX, x), Math.min(minY, y), Math.max(maxX, x), Math.max(maxY, y)];
  return {
    venue,
    track,
    w: (maxX - minX) * SCALE + margin * 2,
    h: (maxY - minY) * SCALE + margin * 2,
    px: (x: number, y: number): [number, number] => {
      const [rx, ry] = rot(x, y);
      return [(rx - minX) * SCALE + margin, (maxY - ry) * SCALE + margin];
    },
  };
}

const svgPath = (points: [number, number][]) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

export function courseTitle(p: CourseShape["props"]) {
  const venue = venueById(p.venue);
  if (!venue) return "ยังไม่ได้เลือกสนาม";
  const track = courseTrack(venue, p);
  return `${venue.name} · ${runLabel(venue, p.surface as Surface, p.distance, track)}`;
}

/** "หญ้า 2500 ม. วงใน": surface, distance, and the loop where the venue has two of that surface. */
function runLabel(venue: Venue, surface: Surface, distance: number, track?: Track) {
  const loop = track ? loopName(venue, track) : "";
  return `${SURFACE_TH[surface] ?? surface} ${distance} ม.${loop ? ` ${loop}` : ""}`;
}

/** Every race a venue runs, from its course map: turf first, then by distance. Values are "track:distance". */
function runsAt(venue: Venue) {
  return venue.tracks
    .flatMap((t) => (t.distances ?? []).map((d) => ({ value: `${t.id}:${d}`, track: t, distance: d, label: runLabel(venue, t.surface, d, t) })))
    .sort((a, b) => a.track.surface.localeCompare(b.track.surface, "en", { sensitivity: "base" }) * -1 || a.distance - b.distance || a.label.localeCompare(b.label));
}

/** Round off the corners a surveyed line leaves (Chaikin's corner cutting); an open line keeps its ends. */
function smooth(points: [number, number][], closedLoop: boolean, rounds = 3) {
  let p = points;
  for (let r = 0; r < rounds; r++) {
    const pairs = closedLoop ? p.map((a, i) => [a, p[(i + 1) % p.length]!] as const) : p.slice(1).map((b, i) => [p[i]!, b] as const);
    const cut = pairs.flatMap(([a, b]): [number, number][] => [
      [a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25],
      [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75],
    ]);
    p = closedLoop ? cut : [p[0]!, ...cut, p[p.length - 1]!];
  }
  return p;
}

/**
 * The race the way a TV studio's magnet board shows it: only the race's own track (and its chute), in the track's own shape but as a
 * wide flat band, one yellow line from the start to the post that drifts from the outside in so its passes never meet, and the race in
 * big letters in the infield.
 */
function CourseSvg({ shape, frame }: { shape: CourseShape; frame: NonNullable<ReturnType<typeof frameOf>> }) {
  const editor = useEditor();
  // Labels stay upright when the board turns; the shape's own render skips rotation-only changes, so follow the turn from the store.
  const turn = useValue("course turn", () => editor.getShape(shape.id)?.rotation ?? 0, [editor, shape.id]);
  const { venue, track, px } = frame;
  const { distance, name, hidePath, hideText, hideStart, hidePost } = shape.props;
  const upright = (-turn * 180) / Math.PI;
  const layout = raceLayout(track, distance);
  const mid = middle(track);
  const half = TV_BAND / 2;
  const band = TV_BAND * SCALE;
  const chute = chuteFor(track, distance)?.chute;
  const loop = smooth(track.line.map(([x, y]) => px(x, y)), true);
  const clip = `${shape.id.replace(/\W/g, "-")}-infield`;

  // The running line: the race's path, each point moved across the band from 30 % outside to 25 % inside as the race goes on.
  const path = layout.path.flat();
  const at = path.reduce<number[]>((acc, p, i) => [...acc, i ? acc[i - 1]! + Math.hypot(p[0] - path[i - 1]![0], p[1] - path[i - 1]![1]) : 0], []);
  const total = at[at.length - 1] || 1;
  const line = path.map(([x, y], i) => {
    const [a, b] = [path[Math.max(0, i - 1)]!, path[Math.min(path.length - 1, i + 1)]!];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nx, ny] = outward({ x, y, dx: (b[0] - a[0]) / len, dy: (b[1] - a[1]) / len }, mid);
    const out = TV_BAND * (0.3 - (0.55 * at[i]!) / total);
    return px(x + nx * out, y + ny * out);
  });

  const across = (sp: Spot, colour: string, width: number) => {
    const [nx, ny] = outward(sp, mid);
    const [a, b] = [px(sp.x - nx * half, sp.y - ny * half), px(sp.x + nx * half, sp.y + ny * half)];
    return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={colour} strokeWidth={width} />;
  };
  const tag = (sp: Spot, text: string) => {
    const [nx, ny] = outward(sp, mid);
    const size = 25 * K;
    const [x, y] = px(sp.x + nx * (half + size / SCALE), sp.y + ny * (half + size / SCALE));
    return (
      <text x={x} y={y} transform={`rotate(${upright} ${x} ${y})`} fontSize={size} fontFamily={FONT} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill={NAVY} stroke="#FFFFFF" strokeWidth={size / 4} paintOrder="stroke">
        {text}
      </text>
    );
  };

  // The race in the infield, as big as the infield allows.
  const xs = loop.map((p) => p[0]);
  const ys = loop.map((p) => p[1]);
  const [w, h] = [Math.max(...xs) - Math.min(...xs) - band, Math.max(...ys) - Math.min(...ys) - band];
  const lines = [name?.trim(), venue.name, `${SURFACE_TH[track.surface]} ${distance} ม.`].filter((t): t is string => !!t);
  const longest = Math.max(...lines.map((t) => t.length));
  const big = Math.max(8 * K, Math.min(Math.max(w, h) * 0.06, (Math.max(w, h) * 0.75) / (0.45 * longest), Math.min(w, h) / (lines.length * 1.4)));
  const [cx, cy] = px(...mid);

  return (
    <SVGContainer>
      <defs>
        <clipPath id={clip}>
          <path d={svgPath(loop) + "Z"} />
        </clipPath>
        <marker id={`${clip}-arrow`} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={4} markerHeight={4} orient="auto">
          <path d="M0 0 L10 5 L0 10 Z" fill={YELLOW} />
        </marker>
      </defs>
      <path d={svgPath(loop) + "Z"} fill="none" stroke={NAVY} strokeWidth={band + 17 * K} clipPath={`url(#${clip})`} />
      {chute && <path d={svgPath(smooth(chute.line.map(([x, y]) => px(x, y)), false))} fill="none" stroke={BAND[chute.surface ?? track.surface]} strokeWidth={band} strokeLinejoin="round" />}
      <path d={svgPath(loop) + "Z"} fill="none" stroke={BAND[track.surface]} strokeWidth={band} strokeLinejoin="round" />
      {!hideStart && across(layout.start, "#FFFFFF", 5.5 * K)}
      {!hidePost && across(layout.post, NAVY, 6.5 * K)}
      {!hidePath && <path d={svgPath(smooth(line, false))} fill="none" stroke={YELLOW} strokeWidth={5 * K} strokeLinejoin="round" strokeLinecap="round" markerEnd={`url(#${clip}-arrow)`} />}
      {!hideStart && tag(layout.start, "ปล่อยตัว")}
      {!hidePost && tag(layout.post, "เส้นชัย")}
      {!hideText && (
      <g transform={`rotate(${upright} ${cx} ${cy})`} fontFamily={FONT} fontWeight={800} fill={NAVY} textAnchor="middle" dominantBaseline="central">
        {lines.map((t, i) => (
          <text key={t} x={cx} y={cy + (i - (lines.length - 1) / 2) * big * 1.15} fontSize={i === 0 && name?.trim() ? big : big * 0.8}>
            {t}
          </text>
        ))}
      </g>
      )}
      <text x={40 * K} y={frame.h - 8 * K} fontSize={10 * K} fontFamily={FONT} fill="#8A8FA8">
        © OpenStreetMap contributors
      </text>
    </SVGContainer>
  );
}

/** The course of the race being planned: a locked background picture at the back of the page. */
export class CourseShapeUtil extends ShapeUtil<CourseShape> {
  static override type = "course" as const;
  static override props = {
    venue: T.string,
    surface: T.string,
    distance: T.positiveNumber,
    track: T.string.optional(),
    hideUnused: T.boolean.optional(),
    name: T.string.optional(),
    hidePath: T.boolean.optional(),
    hideText: T.boolean.optional(),
    hideStart: T.boolean.optional(),
    hidePost: T.boolean.optional(),
  };

  getDefaultProps(): CourseShape["props"] {
    return { venue: "tokyo", surface: "Turf", distance: 2400 };
  }
  getGeometry(shape: CourseShape) {
    const { w, h } = frameOf(shape.props) ?? { w: 400, h: 300 };
    return new Rectangle2d({ width: w, height: h, isFilled: false });
  }
  override canResize() {
    return false;
  }
  override canEdit() {
    return false;
  }
  override hideRotateHandle() {
    return true;
  }
  component(shape: CourseShape) {
    const frame = frameOf(shape.props);
    return frame ? <CourseSvg shape={shape} frame={frame} /> : null;
  }
  getIndicatorPath(shape: CourseShape) {
    const { w, h } = this.getGeometry(shape).bounds;
    const p = new Path2D();
    p.rect(0, 0, w, h);
    return p;
  }
}

/** The page's course, if it has one. */
export const pageCourse = (editor: Editor) => editor.getCurrentPageShapes().find((s): s is CourseShape => s.type === "course");

/** Put the course on the page, or change it, keeping its middle and its turn. */
export function placeCourse(editor: Editor, props: CourseShape["props"]) {
  const { w, h } = frameOf(props)!;
  const old = pageCourse(editor);
  const center = old ? editor.getShapePageBounds(old)!.center : editor.getViewportPageBounds().center;
  const rotation = old?.rotation ?? 0;
  const origin = Vec.Sub(center, Vec.Rot(new Vec(w / 2, h / 2), rotation));
  editor.markHistoryStoppingPoint("course");
  editor.run(
    () => {
      if (old) editor.updateShape({ id: old.id, type: "course", x: origin.x, y: origin.y, props });
      else {
        editor.createShape({ type: "course", x: origin.x, y: origin.y, isLocked: true, props });
        editor.sendToBack([pageCourse(editor)!.id]);
      }
    },
    { ignoreShapeLock: true },
  );
  // A TV board's band is four horses wide at TV_HORSES; smaller horses would be lost on it.
  if (horseScale(editor) < TV_HORSES) setHorseSize(editor, TV_HORSES);
  if (!old) editor.zoomToBounds(editor.getShapePageBounds(pageCourse(editor)!)!, { animation: { duration: 300 }, inset: 40 });
}

/**
 * Page points of the starting gate: `count` stalls across the track at the start, centred on the running line,
 * stall 1 on the inside, odd and even stalls staggered front and back. Undefined without a course.
 */
export function startGate(editor: Editor, count: number): Vec[] | undefined {
  const course = pageCourse(editor);
  const frame = course && frameOf(course.props);
  const track = frame?.track;
  if (!course || !track) return;
  const { distance } = course.props;
  const { spotAt } = raceLayout(track, distance);
  const { px } = frame;
  const toPage = editor.getShapePageTransform(course);
  // Four abreast across the band, stall 1 on the inside, rows after the start, every other lane half a horse further on.
  const size = (HORSE_PX * horseScale(editor)) / SCALE;
  return Array.from({ length: count }, (_, i) => {
    const [row, lane] = [Math.floor(i / 4), i % 4];
    const sp = spotAt(Math.max(0, distance - (row + 0.6 + (lane % 2) * 0.5) * size * 1.15));
    const [ox, oy] = outward(sp, middle(track));
    const m = ((lane - 1.5) * TV_BAND) / 4;
    return Vec.From(toPage.applyToPoint(Vec.FromArray(px(sp.x + ox * m, sp.y + oy * m))));
  });
}

/**
 * Turn everything on the page by `delta` radians round the middle of the course (or of everything, without one),
 * so the course and what is drawn on it stay together.
 */
export function rotateBoard(editor: Editor, delta: number, mark = true) {
  // The presentation frame stays square to the screen it stands for.
  const shapes = editor.getCurrentPageShapes().filter((s) => s.parentId === editor.getCurrentPageId() && s.type !== "screen");
  if (!shapes.length) return;
  if (mark) editor.markHistoryStoppingPoint("rotate board");
  editor.run(
    () => {
      // Horses stay upright on their own (HorseShapeUtil.onBeforeUpdate).
      editor.rotateShapesBy(shapes, delta, { center: boardCenter(editor) });
    },
    { ignoreShapeLock: true },
  );
}
const boardCenter = (editor: Editor) => {
  const course = pageCourse(editor);
  return (course ? editor.getShapePageBounds(course) : editor.getCurrentPageBounds())?.center ?? new Vec();
};

/**
 * Shift + Space, then drag: turn the board freely, like turning the canvas in a drawing app. One drag is one undo
 * step. Returns the cleanup.
 */
export function rotateByDrag(editor: Editor) {
  const container = editor.getContainer();
  let held = false;
  let last: number | null = null;
  const angle = (e: PointerEvent) => Vec.Angle(boardCenter(editor), editor.screenToPage({ x: e.clientX, y: e.clientY }));
  const setHeld = (on: boolean) => {
    held = on && !editor.getIsReadonly();
    container.style.cursor = held ? "grab" : "";
  };
  const keys = (e: KeyboardEvent) => {
    if (e.code !== "Space") return;
    if (e.type === "keyup") return setHeld(false);
    if (!e.shiftKey || (e.target as HTMLElement).closest("input, textarea, [contenteditable]")) return;
    e.stopPropagation(); // not tldraw's Space = hand tool
    e.preventDefault();
    setHeld(true);
  };
  const down = (e: PointerEvent) => {
    if (!held) return;
    e.stopPropagation(); // not a click on the board
    editor.markHistoryStoppingPoint("rotate board");
    last = angle(e);
  };
  const move = (e: PointerEvent) => {
    if (last === null) return;
    e.stopPropagation();
    const now = angle(e);
    rotateBoard(editor, now - last, false);
    last = now;
  };
  const up = () => {
    last = null;
  };
  const blur = () => (setHeld(false), up());
  window.addEventListener("keydown", keys, true);
  window.addEventListener("keyup", keys, true);
  window.addEventListener("blur", blur);
  container.addEventListener("pointerdown", down, true);
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  return () => {
    window.removeEventListener("keydown", keys, true);
    window.removeEventListener("keyup", keys, true);
    window.removeEventListener("blur", blur);
    container.removeEventListener("pointerdown", down, true);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
  };
}

const STEP = Math.PI / 12; // 15°
const btn = "grid size-10 cursor-pointer place-items-center text-ink hover:bg-band disabled:cursor-default disabled:opacity-30";

/** Course and board turn, top middle: what the page shows, and (for editors) a picker and turn buttons. */
export function CourseBar() {
  const editor = useEditor();
  const readonly = useReadonly();
  const course = useValue("page course", () => pageCourse(editor), [editor]);
  const [open, setOpen] = useState(false);
  const turn = (delta: number) => rotateBoard(editor, delta);
  const deg = course ? Math.round((((course.rotation * 180) / Math.PI) % 360 + 360) % 360) : 0;

  return (
    <div className="pointer-events-auto relative m-2">
      <div className="flex items-center border border-band-alt bg-background shadow-md">
        <button
          type="button"
          disabled={readonly}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex h-10 max-w-[30vw] cursor-pointer items-center gap-2 px-2 font-display text-base font-semibold sm:px-3 sm:text-lg whitespace-nowrap text-ink hover:bg-band disabled:cursor-default disabled:hover:bg-transparent sm:max-w-none"
        >
          <span className="hidden sm:contents"><TldrawUiIcon icon="geo-oval" label="สนาม" small /></span>
          <span className="truncate">{course ? courseTitle(course.props) : "เลือกสนาม"}</span>
        </button>
        {!readonly && (
          <>
            <button type="button" className={btn} title="หมุนกระดานทวนเข็ม 15° (หมุนอิสระ: Shift + Space แล้วลาก)" aria-label="หมุนกระดานทวนเข็ม 15°" onClick={() => turn(-STEP)}>
              <TldrawUiIcon icon="rotate-ccw" label="หมุนทวนเข็ม" small />
            </button>
            <button type="button" className={btn} title="หมุนกระดานตามเข็ม 15° (หมุนอิสระ: Shift + Space แล้วลาก)" aria-label="หมุนกระดานตามเข็ม 15°" onClick={() => turn(STEP)}>
              <TldrawUiIcon icon="rotate-cw" label="หมุนตามเข็ม" small />
            </button>
            {course && deg !== 0 && (
              <button type="button" className="h-10 cursor-pointer px-3 text-sm text-ink hover:bg-band" onClick={() => turn(-course.rotation)}>
                ตั้งตรง ({deg}°)
              </button>
            )}
          </>
        )}
      </div>
      {open && !readonly && <CoursePicker current={course?.props} onDone={() => setOpen(false)} />}
    </div>
  );
}

type Hide = Pick<Required<CourseShape["props"]>, "hidePath" | "hideText" | "hideStart" | "hidePost">;
const PARTS: [keyof Hide, string][] = [
  ["hidePath", "เส้นเหลือง"],
  ["hideText", "ข้อความกลางสนาม"],
  ["hideStart", "จุดปล่อยตัว"],
  ["hidePost", "เส้นชัย"],
];

const select = "h-10 w-full border border-band-alt bg-background px-2 text-base text-ink focus:border-royal";

function CoursePicker({ current, onDone }: { current?: CourseShape["props"]; onDone: () => void }) {
  const editor = useEditor();
  const [venueId, setVenueId] = useState(current?.venue ?? "tokyo");
  const [run, setRun] = useState(() => {
    const v = current && venueById(current.venue);
    return v ? `${courseTrack(v, current)?.id}:${current.distance}` : "turf:2400";
  });
  const venue = venueById(venueId)!;
  const runs = runsAt(venue);
  const shown = runs.find((r) => r.value === run) ?? runs[0]!;
  const [name, setName] = useState(current?.name ?? "");
  const [hide, setHide] = useState<Hide>(() => Object.fromEntries(PARTS.map(([k]) => [k, current?.[k] ?? false])) as Hide);

  /** A part switched on or off shows at once on a placed course; a new course takes the switches when placed. */
  function toggle(key: keyof Hide, off: boolean) {
    setHide((h) => ({ ...h, [key]: off }));
    const old = pageCourse(editor);
    if (!old) return;
    editor.markHistoryStoppingPoint("course part");
    editor.run(() => editor.updateShape({ id: old.id, type: "course", props: { [key]: off } }), { ignoreShapeLock: true });
  }

  function pickRace(name: string) {
    const p = RACE_PRESETS.find((r) => r.name === name);
    const v = p && venueById(p.venue);
    if (!p || !v) return;
    setVenueId(p.venue);
    setRun(`${trackFor(v, p.surface, p.distance)?.id}:${p.distance}`);
    setName(p.name);
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    placeCourse(editor, {
      venue: venueId,
      surface: shown.track.surface,
      distance: shown.distance,
      track: shown.track.id,
      name: name.trim(),
      ...hide,
    });
    onDone();
  }

  return (
    <form onSubmit={submit} aria-label="เลือกสนาม" className="absolute top-full right-0 mt-1 grid w-80 gap-3 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 border border-band-alt bg-background p-4 shadow-md">
      <Field label="เรซ G1 / JpnI (ไม่บังคับ)">
        <select className={select} defaultValue="" onChange={(e) => pickRace(e.currentTarget.value)}>
          <option value="">เลือกเอง</option>
          {RACE_PRESETS.map((r) => (
            <option key={r.name}>{r.name}</option>
          ))}
        </select>
      </Field>
      <Field label="สนาม">
        <select className={select} value={venueId} onChange={(e) => setVenueId(e.currentTarget.value)}>
          {(["JRA", "NAR"] as const).map((org) => (
            <optgroup key={org} label={org}>
              {VENUES.filter((v) => v.org === org).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Field>
      <Field label="ระยะ">
        <select className={select} value={shown.value} onChange={(e) => setRun(e.currentTarget.value)}>
          {runs.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="ชื่อเรส (กลางสนาม)">
        <Input value={name} maxLength={60} onChange={(e) => setName(e.currentTarget.value)} />
      </Field>
      <fieldset className="grid grid-cols-2 gap-2 text-sm text-ink">
        <legend className="mb-1">แสดงบนแผนที่</legend>
        {PARTS.map(([key, label]) => (
          <label key={key} className="flex items-center gap-2">
            <input type="checkbox" checked={!hide[key]} onChange={(e) => toggle(key, !e.currentTarget.checked)} className="accent-royal" />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="flex gap-2">
        <Button type="submit">
          {current ? "เปลี่ยนสนาม" : "วางสนาม"}
        </Button>
        {current && (
          <Button
            type="button"
            variant="plain"
            onClick={() => {
              const old = pageCourse(editor)!;
              editor.markHistoryStoppingPoint("remove course");
              editor.run(() => editor.deleteShapes([old.id]), { ignoreShapeLock: true });
              onDone();
            }}
          >
            เอาออก
          </Button>
        )}
        <Button type="button" variant="plain" onClick={onDone}>
          ปิด
        </Button>
      </div>
    </form>
  );
}
