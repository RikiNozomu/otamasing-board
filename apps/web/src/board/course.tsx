import {
  GRADED_DISTANCES,
  RACE_PRESETS,
  raceLayout,
  type Spot,
  type Surface,
  type Track,
  trackFor,
  type Venue,
  venueBounds,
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
    course: { venue: string; surface: string; distance: number };
  }
}
export type CourseShape = TLShape<"course">;

/**
 * Pixels per metre on the board: big enough that horse tokens at their real spacing fit across a track. `K` scales
 * the drawing's lines and labels, which were sized for 2 px/m; the margin around a venue holds the labels.
 */
const SCALE = 8;
const K = SCALE / 2;
const MARGIN = 140 * K;
export const SURFACE_TH: Record<Surface, string> = { Turf: "หญ้า", Dirt: "ทราย" };
const BAND: Record<Surface, { color: string; width: number }> = {
  Turf: { color: "#2E9E5B", width: 20 },
  Dirt: { color: "#C8A15A", width: 16 },
};
/**
 * Page pixels between two stalls at the gate (1.25 m), whatever the horses' size, so the track keeps its width; odd
 * stalls stand `STAGGER` (times the horse size) ahead of even ones so bigger discs don't overlap.
 */
export const STALL = 10;
export const STAGGER = 11;
/** The page's horse size, from its meta: a multiple of the to-scale disc. Default 2x, so numbers are readable. */
export function horseScale(editor: Editor) {
  const v = editor.getCurrentPage().meta.horseSize;
  return typeof v === "number" && v >= 0.5 && v <= 4 ? v : 2;
}
const NAVY = "#0A056B";
const YELLOW = "#FFED0D";
const FONT = "'Otamasing Display', 'Arial Narrow', sans-serif";

/** Page pixels for a venue: x east, y down, the venue's box starting at the margin. */
function frameOf(venue: Venue) {
  const b = venueBounds(venue);
  return {
    w: (b.maxX - b.minX) * SCALE + MARGIN * 2,
    h: (b.maxY - b.minY) * SCALE + MARGIN * 2,
    px: (x: number, y: number): [number, number] => [(x - b.minX) * SCALE + MARGIN, (b.maxY - y) * SCALE + MARGIN],
  };
}

const svgPath = (points: [number, number][]) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

export function courseTitle(p: CourseShape["props"]) {
  const venue = venueById(p.venue);
  return venue ? `${venue.name} · ${SURFACE_TH[p.surface as Surface] ?? p.surface} ${p.distance} ม.` : "ยังไม่ได้เลือกสนาม";
}

function CourseSvg({ shape }: { shape: CourseShape }) {
  const editor = useEditor();
  const field = useValue("runners", () => editor.getCurrentPageShapes().filter((s) => s.type === "horse").length, [editor]);
  const venue = venueById(shape.props.venue);
  if (!venue) return null;
  const { px } = frameOf(venue);
  const track = trackFor(venue, shape.props.surface as Surface, shape.props.distance);
  const layout = track && raceLayout(track, shape.props.distance);

  // Labels go on the outside of the loop: away from its middle.
  const mid = track ? track.line.reduce(([sx, sy], [x, y]) => [sx + x / track.line.length, sy + y / track.line.length], [0, 0]) : [0, 0];
  const across = (s: Spot, half: number) => {
    let [nx, ny] = [-s.dy, s.dx];
    if (nx * (s.x - mid[0]!) + ny * (s.y - mid[1]!) < 0) [nx, ny] = [-nx, -ny];
    return { a: px(s.x - nx * half, s.y - ny * half), b: px(s.x + nx * half, s.y + ny * half), out: (m: number) => px(s.x + nx * m, s.y + ny * m) };
  };
  // The race line runs just inside the inner rail: each point moved `m` metres towards the loop's middle.
  const inside = (line: [number, number][], m: number) =>
    line.map(([x, y], i): [number, number] => {
      const [ax, ay] = line[Math.max(0, i - 1)]!;
      const [bx, by] = line[Math.min(line.length - 1, i + 1)]!;
      const len = Math.hypot(bx - ax, by - ay) || 1;
      let [nx, ny] = [-(by - ay) / len, (bx - ax) / len];
      if (nx * (x - mid[0]!) + ny * (y - mid[1]!) > 0) [nx, ny] = [-nx, -ny];
      return px(x + nx * m, y + ny * m);
    });
  const label = (at: [number, number], text: string, size: number, key?: string | number) => (
    <text
      key={key}
      x={at[0]}
      y={at[1]}
      fontSize={size}
      fontFamily={FONT}
      fontWeight={700}
      textAnchor="middle"
      dominantBaseline="central"
      fill={NAVY}
      stroke="#FFFFFF"
      strokeWidth={size / 4}
      paintOrder="stroke"
    >
      {text}
    </text>
  );
  const bar = (s: Spot, half: number, width: number, color: string) => {
    const { a, b } = across(s, half);
    return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={color} strokeWidth={width} strokeLinecap="square" />;
  };

  // The race's track goes on top, wide enough for the page's runners abreast; `edge` is its half width in metres.
  const bandPx = (t: Track) => Math.max(BAND[t.surface].width * SCALE, t === track ? field * STALL + 8 : 0);
  const edge = track ? bandPx(track) / 2 / SCALE : 0;
  const rail = edge + 1 + (2 * K) / SCALE; // in the infield, 1 m clear of the band, so it never sits under the runners
  const bands = [...venue.tracks].sort((a, b) => (a === track ? 1 : b === track ? -1 : a.surface === b.surface ? 0 : a.surface === "Turf" ? -1 : 1));
  return (
    <SVGContainer>
      {bands.map((t) => (
        <g key={t.id} stroke={BAND[t.surface].color} strokeWidth={bandPx(t)} strokeOpacity={0.35} fill="none" strokeLinejoin="round">
          <path d={svgPath(t.line.map(([x, y]) => px(x, y))) + "Z"} />
          {t.chute && <path d={svgPath(t.chute.line.map(([x, y]) => px(x, y)))} strokeLinecap="round" />}
        </g>
      ))}
      <g stroke="#8A8FA8" strokeWidth={1.5 * K} fill="none">
        {venue.outline.map((line, i) => (
          <path key={i} d={svgPath(line.map(([x, y]) => px(x, y)))} />
        ))}
      </g>
      {layout && (
        <>
          <g fill="none" strokeLinejoin="round" strokeLinecap="round">
            {layout.path.map((line, i) => (
              <path key={`n${i}`} d={svgPath(inside(line, rail))} stroke={NAVY} strokeWidth={4 * K} />
            ))}
            {layout.path.map((line, i) => (
              <path key={`y${i}`} d={svgPath(inside(line, rail))} stroke={YELLOW} strokeWidth={2 * K} />
            ))}
          </g>
          {layout.marks.map(({ remaining, spot }) => (
            <g key={remaining}>
              {bar(spot, Math.max(9, edge), 3 * K, NAVY)}
              {label(across(spot, 0).out(edge + 16), String(remaining), 22 * K)}
            </g>
          ))}
          {bar(layout.post, Math.max(16, edge + 4), 6 * K, NAVY)}
          {label(across(layout.post, 0).out(edge + 32), "เส้นชัย", 32 * K)}
          {bar(layout.start, Math.max(16, edge + 4), 1.5 * K, NAVY)}
          <Arrow from={layout.start} px={px} />
          {label(across(layout.start, 0).out(edge + 32), `ปล่อยตัว ${shape.props.distance}`, 32 * K)}
        </>
      )}
      {label([MARGIN, MARGIN / 2], courseTitle(shape.props), 44 * K)}
      <text x={MARGIN} y={frameOf(venue).h - 24 * K} fontSize={14 * K} fontFamily={FONT} fill="#8A8FA8">
        © OpenStreetMap contributors
      </text>
    </SVGContainer>
  );
}

/** An arrow head just after the start, pointing the way the race runs. */
function Arrow({ from, px }: { from: Spot; px: (x: number, y: number) => [number, number] }) {
  const tip = px(from.x + from.dx * 10, from.y + from.dy * 10);
  const base = px(from.x + from.dx * 4, from.y + from.dy * 4);
  const [ux, uy] = [tip[0] - base[0], tip[1] - base[1]];
  const pts = [tip, [base[0] - uy * 0.6, base[1] + ux * 0.6], [base[0] + uy * 0.6, base[1] - ux * 0.6]];
  return <polygon points={pts.map((p) => p.join(",")).join(" ")} fill={NAVY} stroke="#FFFFFF" strokeWidth={2 * K} />;
}

/** The course of the race being planned: a locked background picture at the back of the page. */
export class CourseShapeUtil extends ShapeUtil<CourseShape> {
  static override type = "course" as const;
  static override props = { venue: T.string, surface: T.string, distance: T.positiveNumber };

  getDefaultProps(): CourseShape["props"] {
    return { venue: "tokyo", surface: "Turf", distance: 2400 };
  }
  getGeometry(shape: CourseShape) {
    const venue = venueById(shape.props.venue);
    const { w, h } = venue ? frameOf(venue) : { w: 400, h: 300 };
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
  const venue = venueById(props.venue)!;
  const { w, h } = frameOf(venue);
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
  const venue = course && venueById(course.props.venue);
  const track = venue && trackFor(venue, course.props.surface as Surface, course.props.distance);
  if (!track) return;
  const { start } = raceLayout(track, course.props.distance);
  const mid = track.line.reduce(([sx, sy], [x, y]) => [sx + x / track.line.length, sy + y / track.line.length], [0, 0]);
  let [nx, ny] = [-start.dy, start.dx];
  if (nx * (start.x - mid[0]!) + ny * (start.y - mid[1]!) < 0) [nx, ny] = [-nx, -ny];
  const { px } = frameOf(venue);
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
  const shapes = editor.getCurrentPageShapes().filter((s) => s.parentId === editor.getCurrentPageId());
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
  const venue = venueById(venueId)!;
  const surfaces = [...new Set(venue.tracks.map((t) => t.surface))];
  const shownSurface = surfaces.includes(surface) ? surface : surfaces[0]!;
  const suggested = GRADED_DISTANCES[venueId]?.[shownSurface] ?? [];
  const metres = Number(distance);
  const valid = Number.isInteger(metres) && metres >= 800 && metres <= 4300;

  function pickRace(name: string) {
    const p = RACE_PRESETS.find((r) => r.name === name);
    if (!p) return;
    setVenueId(p.venue);
    setSurface(p.surface);
    setDistance(String(p.distance));
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    placeCourse(editor, { venue: venueId, surface: shownSurface, distance: metres });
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
