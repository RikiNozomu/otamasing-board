import {
  GRADED_DISTANCES,
  RACE_PRESETS,
  raceLayout,
  type Spot,
  type Surface,
  type Track,
  trackFor,
  type Venue,
  trackWidth,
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
    /** `track`: the loop picked by hand (a track id); without it the distance picks one. */
    course: { venue: string; surface: string; distance: number; track?: string };
  }
}
export type CourseShape = TLShape<"course">;

/** Pixels per metre on the board: big enough that horse tokens at their real spacing fit across a track. `K` scales lines and labels. */
const SCALE = 8;
const K = SCALE / 2;
const MARGIN = 40 * K;
export const SURFACE_TH: Record<Surface, string> = { Turf: "หญ้า", Dirt: "ทราย" };
const BAND: Record<Surface, string> = { Turf: "#2E9E5B", Dirt: "#C8A15A" };
/**
 * Page pixels between two stalls at the gate (1.25 m), whatever the horses' size; tracks are drawn at their real width and a
 * field too big for one just runs over its edge. Odd stalls stand `STAGGER` (times the horse size) ahead of even ones.
 */
export const STALL = 10;
export const STAGGER = 11;
/** The page's horse size, from its meta: a multiple of the to-scale disc. Default 2x, so numbers are readable. */
export function horseScale(editor: Editor) {
  const v = editor.getCurrentPage().meta.horseSize;
  return typeof v === "number" && v >= 0.5 && v <= 4 ? v : 2;
}
const NAVY = "#0A056B";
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
 * Where a course's metres land on the page: turned so the race's finish line is at the bottom, x right, y down, the
 * tracks' box starting at the margin. Undefined for an unknown venue.
 */
function frameOf(p: CourseShape["props"]) {
  const venue = venueById(p.venue);
  if (!venue) return;
  const track = courseTrack(venue, p);
  let turn = 0;
  if (track) {
    // Turn the post's outward side to face south, which is down on the page.
    const [nx, ny] = outward(raceLayout(track, p.distance).post, middle(track));
    turn = -Math.PI / 2 - Math.atan2(ny, nx);
  }
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const rot = (x: number, y: number): [number, number] => [x * c - y * s, x * s + y * c];
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const t of venue.tracks)
    for (const [x, y] of [t.line, ...(t.chutes ?? []).map((c) => c.line)].flat().map(([x, y]) => rot(x, y)))
      [minX, minY, maxX, maxY] = [Math.min(minX, x), Math.min(minY, y), Math.max(maxX, x), Math.max(maxY, y)];
  return {
    venue,
    track,
    w: (maxX - minX) * SCALE + MARGIN * 2,
    h: (maxY - minY) * SCALE + MARGIN * 2,
    px: (x: number, y: number): [number, number] => {
      const [rx, ry] = rot(x, y);
      return [(rx - minX) * SCALE + MARGIN, (maxY - ry) * SCALE + MARGIN];
    },
  };
}

const svgPath = (points: [number, number][]) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

export function courseTitle(p: CourseShape["props"]) {
  const venue = venueById(p.venue);
  if (!venue) return "ยังไม่ได้เลือกสนาม";
  const track = courseTrack(venue, p);
  const loop = track ? loopName(venue, track) : "";
  return `${venue.name} · ${SURFACE_TH[p.surface as Surface] ?? p.surface}${loop ? ` ${loop}` : ""} ${p.distance} ม.`;
}

/** Just the tracks, the finish, the start and a thin dashed line every 200 m. */
function CourseSvg({ shape }: { shape: CourseShape }) {
  const editor = useEditor();
  const frame = frameOf(shape.props);
  if (!frame) return null;
  const { venue, track, px } = frame;
  const layout = track && raceLayout(track, shape.props.distance);
  const mid = track ? middle(track) : ([0, 0] as [number, number]);

  // Every track at its real width, the race's on top; `edge` is its half width in metres.
  const bandPx = (t: Track) => trackWidth(venue, t) * SCALE;
  const edge = track ? bandPx(track) / 2 / SCALE : 0;
  const across = (sp: Spot, from: number, to: number) => {
    const [nx, ny] = outward(sp, mid);
    return { a: px(sp.x + nx * from, sp.y + ny * from), b: px(sp.x + nx * to, sp.y + ny * to) };
  };
  const bar = (sp: Spot, width: number, dash?: string) => {
    const { a, b } = across(sp, -edge, edge);
    return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={NAVY} strokeWidth={width} strokeDasharray={dash} />;
  };
  // Labels sit just outside the track and stay upright when the board turns, like the horses' names.
  // The shape's own render skips rotation-only changes, so follow the turn from the store.
  const turn = useValue("course turn", () => editor.getShape(shape.id)?.rotation ?? 0, [editor, shape.id]);
  const upright = (-turn * 180) / Math.PI;
  const label = (sp: Spot, text: string, size: number) => {
    const { a } = across(sp, edge + size / SCALE, 0);
    return (
      <text x={a[0]} y={a[1]} transform={`rotate(${upright} ${a[0]} ${a[1]})`} fontSize={size} fontFamily={FONT} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill={NAVY} stroke="#FFFFFF" strokeWidth={size / 4} paintOrder="stroke">
        {text}
      </text>
    );
  };
  const bands = [...venue.tracks].sort((a, b) => (a === track ? 1 : b === track ? -1 : a.surface === b.surface ? 0 : a.surface === "Turf" ? -1 : 1));
  return (
    <SVGContainer>
      {bands.map((t) => (
        <g key={t.id} stroke={BAND[t.surface]} strokeWidth={bandPx(t)} strokeOpacity={0.35} fill="none" strokeLinejoin="round">
          <path d={svgPath(t.line.map(([x, y]) => px(x, y))) + "Z"} />
          {t.chutes?.map((c, i) => (
            <path key={i} d={svgPath(c.line.map(([x, y]) => px(x, y)))} stroke={c.surface && BAND[c.surface]} strokeLinecap="round" />
          ))}
        </g>
      ))}
      {layout && (
        <>
          {layout.marks.map(({ remaining, spot }) => (
            <g key={remaining}>
              {bar(spot, 1 * K, `${6 * K} ${4 * K}`)}
              {label(spot, String(remaining), 14 * K)}
            </g>
          ))}
          {bar(layout.post, 1.5 * K)}
          {label(layout.post, "เส้นชัย", 18 * K)}
          {bar(layout.start, 1.5 * K)}
          <Arrow from={layout.start} px={px} />
          {label(layout.start, `ปล่อยตัว ${shape.props.distance}`, 18 * K)}
        </>
      )}
      <text x={MARGIN} y={frame.h - 8 * K} fontSize={10 * K} fontFamily={FONT} fill="#8A8FA8">
        © OpenStreetMap contributors
      </text>
    </SVGContainer>
  );
}

/** A small arrow head just after the start, pointing the way the race runs. */
function Arrow({ from, px }: { from: Spot; px: (x: number, y: number) => [number, number] }) {
  const tip = px(from.x + from.dx * 6, from.y + from.dy * 6);
  const base = px(from.x + from.dx * 2, from.y + from.dy * 2);
  const [ux, uy] = [tip[0] - base[0], tip[1] - base[1]];
  const pts = [tip, [base[0] - uy * 0.5, base[1] + ux * 0.5], [base[0] + uy * 0.5, base[1] - ux * 0.5]];
  return <polygon points={pts.map((p) => p.join(",")).join(" ")} fill={NAVY} />;
}

/** The course of the race being planned: a locked background picture at the back of the page. */
export class CourseShapeUtil extends ShapeUtil<CourseShape> {
  static override type = "course" as const;
  static override props = { venue: T.string, surface: T.string, distance: T.positiveNumber, track: T.string.optional() };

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
    return <CourseSvg shape={shape} />;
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
  const { start } = raceLayout(track, course.props.distance);
  const [nx, ny] = outward(start, middle(track));
  const { px } = frame;
  const toPage = editor.getShapePageTransform(course);
  return Array.from({ length: count }, (_, i) => {
    const m = ((i - (count - 1) / 2) * STALL) / SCALE;
    // Staggered: odd stalls (1, 3, ...) a disc ahead of even ones, so neighbours don't overlap.
    const f = ((i % 2 ? -0.5 : 0.5) * STAGGER * horseScale(editor)) / SCALE;
    return Vec.From(toPage.applyToPoint(Vec.FromArray(px(start.x + nx * m + start.dx * f, start.y + ny * m + start.dy * f))));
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
      editor.rotateShapesBy(shapes, delta, { center: boardCenter(editor) });
      // Horses move with the board but stay upright, so their numbers and names stay readable.
      for (const s of shapes) {
        if (s.type !== "horse") continue;
        const c = editor.getShapePageBounds(s.id)!.center;
        const r = editor.getShapeGeometry(s.id).bounds.w / 2;
        editor.updateShape({ id: s.id, type: "horse", rotation: 0, x: c.x - r, y: c.y - r });
      }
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

const select = "h-10 w-full border border-band-alt bg-background px-2 text-base text-ink focus:border-royal";

function CoursePicker({ current, onDone }: { current?: CourseShape["props"]; onDone: () => void }) {
  const editor = useEditor();
  const [venueId, setVenueId] = useState(current?.venue ?? "tokyo");
  const [surface, setSurface] = useState<Surface>((current?.surface as Surface) ?? "Turf");
  const [distance, setDistance] = useState(String(current?.distance ?? 2400));
  const [loop, setLoop] = useState(current?.track ?? "");
  const venue = venueById(venueId)!;
  const surfaces = [...new Set(venue.tracks.map((t) => t.surface))];
  const shownSurface = surfaces.includes(surface) ? surface : surfaces[0]!;
  const suggested = GRADED_DISTANCES[venueId]?.[shownSurface] ?? [];
  const metres = Number(distance);
  const valid = Number.isInteger(metres) && metres >= 800 && metres <= 4300;
  const loops = venue.tracks.filter((t) => t.surface === shownSurface);
  const auto = trackFor(venue, shownSurface, metres);
  const shownLoop = loops.some((t) => t.id === loop) ? loop : "";

  function pickRace(name: string) {
    const p = RACE_PRESETS.find((r) => r.name === name);
    if (!p) return;
    setVenueId(p.venue);
    setSurface(p.surface);
    setDistance(String(p.distance));
    setLoop("");
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    placeCourse(editor, { venue: venueId, surface: shownSurface, distance: metres, track: shownLoop || undefined });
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
      <fieldset className="grid gap-1">
        <legend className="mb-1 text-sm font-medium text-ink">พื้น</legend>
        <div className="flex gap-4">
          {surfaces.map((s) => (
            <label key={s} className="flex items-center gap-2">
              <input type="radio" name="surface" checked={s === shownSurface} onChange={() => setSurface(s)} className="accent-royal" />
              {SURFACE_TH[s]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="ระยะ (เมตร)" hint={suggested.length ? `ระยะเรซ grade: ${suggested.join(", ")}` : undefined}>
        <Input type="number" min={800} max={4300} step={100} list="course-distances" value={distance} onChange={(e) => setDistance(e.currentTarget.value)} required />
        <datalist id="course-distances">
          {suggested.map((d) => (
            <option key={d} value={d} />
          ))}
        </datalist>
      </Field>
      {loops.length > 1 && (
        <Field label="ลู่">
          <select className={select} value={shownLoop} onChange={(e) => setLoop(e.currentTarget.value)}>
            <option value="">อัตโนมัติตามระยะ{auto ? ` (${loopName(venue, auto)})` : ""}</option>
            {loops.map((t) => (
              <option key={t.id} value={t.id}>
                {loopName(venue, t)}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={!valid}>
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
