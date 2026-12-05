import { venueByName } from "@board/shared/courses";
import { type CompactRace, compactFile, NATIONS, NUMBER_SCHEMES, type NumberScheme, SCHEME_TH, schemeColors } from "@board/shared/horses";
import { type ChangeEvent, type CSSProperties, type FormEvent, useLayoutEffect, useRef, useState } from "react";
import { atom, Box, Circle2d, type Editor, HTMLContainer, ShapeUtil, T, type TLShape, TldrawUiIcon, useEditor, useReadonly, useValue, Vec } from "tldraw";
import { Button, Field, Input } from "../components/ui";
import { horseScale, MAX_HORSE_SIZE, pageCourse, placeCourse, STAGGER, STALL, startGate } from "./course";
import { FLAGS } from "./flags";

declare module "tldraw" {
  interface TLGlobalShapePropsMap {
    horse: { number: number; name: string; jockey: string; horseCountry: string; jockeyCountry: string; bg: string; fg: string; edge: string; size: number };
  }
}
// Not shapes.ts's isHex: shapes.ts imports this file.
const isHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v);
/** Set on the presentation view: a horse someone points at or selects shows its name there as it does for them. */
export const $watching = atom("watching", false);

export type HorseShape = TLShape<"horse">;
type HorseProps = HorseShape["props"];

/** Token size in page pixels at 1x: about a horse's width at the board's scale. Each horse keeps its own `size`. */
const SIZE = 9;

export type LabelMode = "on" | "off" | "hover";
const LABEL_TH: Record<LabelMode, string> = { on: "แสดงตลอด", hover: "เมื่อชี้/เลือก", off: "ซ่อน" };
/** Per-page horse settings, kept in the page's meta so everyone in the room sees the same. */
export type LabelSide = "right" | "left" | "top" | "bottom";
const SIDE_TH: Record<LabelSide, string> = { right: "ขวา", left: "ซ้าย", top: "บน", bottom: "ล่าง" };
/** Where the label sits round the disc. */
const SIDE_STYLE: Record<LabelSide, { className: string; style: (size: number) => CSSProperties }> = {
  right: { className: "top-1/2 -translate-y-1/2 justify-items-start", style: (size) => ({ left: size * (1 + 1.5 / SIZE) }) },
  left: { className: "top-1/2 -translate-y-1/2 justify-items-end", style: (size) => ({ right: size * (1 + 1.5 / SIZE) }) },
  top: { className: "left-1/2 -translate-x-1/2 justify-items-center", style: (size) => ({ bottom: size * (1 + 1 / SIZE) }) },
  bottom: { className: "left-1/2 -translate-x-1/2 justify-items-center", style: (size) => ({ top: size * (1 + 1 / SIZE) }) },
};
export type HorseSettings = {
  numberScheme: NumberScheme;
  labels: LabelMode;
  side: LabelSide;
  showName: boolean;
  showJockey: boolean;
  showFlags: boolean;
  /** Label size, 1 = names two thirds of the disc's width. */
  labelSize: number;
  /** Horse size for the page, 1 = to scale (9 px); new horses and the gate follow it. */
  horseSize: number;
};
const SHOW: [key: "showName" | "showJockey" | "showFlags", label: string][] = [
  ["showName", "ชื่อม้า"],
  ["showJockey", "จ็อกกี้"],
  ["showFlags", "ธงชาติ"],
];

export function horseSettings(editor: Editor): HorseSettings {
  const meta = editor.getCurrentPage().meta as Partial<HorseSettings>;
  return {
    numberScheme: NUMBER_SCHEMES.includes(meta.numberScheme as NumberScheme) ? meta.numberScheme! : "jp",
    labels: meta.labels === "off" || meta.labels === "hover" ? meta.labels : "on",
    side: meta.side && meta.side in SIDE_TH ? meta.side : "right",
    showName: meta.showName !== false,
    // By default just the horse's name, on the right.
    showJockey: meta.showJockey === true,
    showFlags: meta.showFlags === true,
    labelSize: typeof meta.labelSize === "number" && meta.labelSize >= 0.5 && meta.labelSize <= 3 ? meta.labelSize : 1,
    horseSize: horseScale(editor),
  };
}

export const pageHorses = (editor: Editor) =>
  editor
    .getCurrentPageShapes()
    .filter((s): s is HorseShape => s.type === "horse")
    .sort((a, b) => a.props.number - b.props.number);

/** A horse's number colours: its own when set, else the page's scheme. */
function colorsOf(p: HorseProps, scheme: NumberScheme, field: number) {
  return isHex(p.bg) ? { bg: p.bg, fg: isHex(p.fg) ? p.fg : "#FFFFFF", edge: isHex(p.edge) ? p.edge : p.bg } : schemeColors(scheme, p.number, field);
}

/** A thin white edge round the label's text instead of a background, so the track shows through. */
const OUTLINE = ["-1 -1", "1 -1", "-1 1", "1 1", "0 -1", "0 1", "-1 0", "1 0"]
  .map((o) => o.split(" ").map((v) => `${Number(v) * 0.08}em`).join(" ") + " 0 #fff")
  .join(", ");

/** A flag the height of the text around it. */
function Flag({ code }: { code: string }) {
  const src = FLAGS[code];
  return src ? <img src={src} alt={code} className="inline-block h-[0.75em] w-[1em] shrink-0 border border-black/20" /> : null;
}

function HorseToken({ shape }: { shape: HorseShape }) {
  const editor = useEditor();
  const settings = useValue("horse settings", () => horseSettings(editor), [editor]);
  const field = useValue("field size", () => pageHorses(editor).length, [editor]);
  const p = shape.props;
  const c = colorsOf(p, settings.numberScheme, field);
  const k = p.size / SIZE;
  return (
    <HTMLContainer>
      <div
        data-horse={p.number}
        className="grid place-items-center rounded-full font-number font-bold leading-none tracking-tighter"
        style={{ width: p.size, height: p.size, background: c.bg, color: c.fg, border: `${k}px solid ${c.edge}`, fontSize: 5 * k, boxShadow: `0 ${k / 2}px ${k}px rgb(0 0 0 / .4)` }}
      >
        {p.number}
      </div>
    </HTMLContainer>
  );
}

function HorseLabel({ shape, settings }: { shape: HorseShape; settings: HorseSettings }) {
  const editor = useEditor();
  const near = useValue(
    "horse hovered",
    () => {
      if (editor.getHoveredShapeId() === shape.id || editor.getSelectedShapeIds().includes(shape.id)) return true;
      // The top shape under their pointer, as tldraw picks the one they hover.
      return (
        $watching.get() &&
        editor.getCollaboratorsOnCurrentPage().some((c) => c.selectedShapeIds.includes(shape.id) || (!!c.cursor && editor.getShapeAtPoint(c.cursor)?.id === shape.id))
      );
    },
    [editor, shape.id],
  );
  const at = useValue("horse at", () => editor.getShapePageBounds(shape.id), [editor, shape.id]);
  const p = shape.props;
  const name = settings.showName && p.name;
  const jockey = settings.showJockey && p.jockey;
  if (!at || !(name || jockey) || !(settings.labels === "on" || (settings.labels === "hover" && near))) return null;
  const flag = (code: string) => settings.showFlags && <Flag code={code} />;
  const k = p.size / SIZE;
  return (
    <div data-horse-label={p.number} className="absolute" style={{ left: at.minX, top: at.minY, width: p.size, height: p.size }}>
      <div
        className={`absolute grid gap-0.5 whitespace-nowrap text-navy ${SIDE_STYLE[settings.side].className}`}
        style={{ ...SIDE_STYLE[settings.side].style(p.size), fontSize: 6 * k * settings.labelSize, textShadow: OUTLINE }}
      >
        {name && (
          <span className="flex items-center gap-[0.25em] font-display text-[1em] leading-tight font-bold">
            {flag(p.horseCountry)}
            {name}
          </span>
        )}
        {jockey && (
          <span className="flex items-center gap-[0.25em] font-display text-[0.75em] leading-tight">
            {flag(p.jockeyCountry)}
            {jockey}
          </span>
        )}
      </div>
    </div>
  );
}

/** Every horse's name and jockey, in a layer of their own above all shapes, so no other horse's disc covers them. */
export function HorseLabels() {
  const editor = useEditor();
  const settings = useValue("horse settings", () => horseSettings(editor), [editor]);
  const horses = useValue("page horses", () => pageHorses(editor), [editor]);
  return (
    <div className="pointer-events-none absolute top-0 left-0 z-[100000]">
      {horses.map((h) => (
        <HorseLabel key={h.id} shape={h} settings={settings} />
      ))}
    </div>
  );
}

/** A runner: its saddle number in a disc, with name and jockey beside it. Stays upright when the board turns. */
export class HorseShapeUtil extends ShapeUtil<HorseShape> {
  static override type = "horse" as const;
  static override props = {
    number: T.positiveInteger,
    name: T.string,
    jockey: T.string,
    horseCountry: T.string,
    jockeyCountry: T.string,
    bg: T.string,
    fg: T.string,
    edge: T.string,
    size: T.positiveNumber,
  };

  getDefaultProps(): HorseProps {
    return { number: 1, name: "", jockey: "", horseCountry: "", jockeyCountry: "", bg: "", fg: "", edge: "", size: SIZE * horseScale(this.editor) };
  }
  getGeometry(shape: HorseShape) {
    return new Circle2d({ radius: shape.props.size / 2, isFilled: true });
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
  // Turning a selection (or the board) moves a horse round but never tilts it, so its number stays upright.
  override onBeforeUpdate(_prev: HorseShape, next: HorseShape) {
    if (!next.rotation) return;
    const r = next.props.size / 2;
    const c = Vec.Rot(new Vec(r, r), next.rotation).add(next);
    return { ...next, rotation: 0, x: c.x - r, y: c.y - r };
  }
  override hideSelectionBoundsFg() {
    return true;
  }
  component(shape: HorseShape) {
    return <HorseToken shape={shape} />;
  }
  getIndicatorPath(shape: HorseShape) {
    const p = new Path2D();
    const r = shape.props.size / 2;
    p.arc(r, r, r + 2, 0, Math.PI * 2);
    return p;
  }
}

/** Where stall `i` (from 0) is: at the course's gate, else staggered in a row across the middle of the screen. */
function stalls(editor: Editor, count: number): Vec[] {
  const gate = startGate(editor, count);
  if (gate) return gate;
  const c = editor.getViewportPageBounds().center;
  const k = horseScale(editor);
  return Array.from({ length: count }, (_, i) => new Vec(c.x + (i - (count - 1) / 2) * STALL, c.y + (i % 2 ? 0.5 : -0.5) * STAGGER * k));
}

/** Replace the page's horses with a race's runners, lined up at the gate; puts the race's course down first if the page has none. */
export function importRace(editor: Editor, race: CompactRace) {
  const venue = venueByName(race.course);
  if (!pageCourse(editor) && venue && race.surface && race.distanceM && venue.tracks.some((t) => t.surface === race.surface))
    placeCourse(editor, { venue: venue.id, surface: race.surface, distance: race.distanceM });
  editor.markHistoryStoppingPoint("import horses");
  const runners = [...race.runners].sort((a, b) => a.number - b.number);
  const at = stalls(editor, Math.max(0, ...runners.map((r) => r.number)));
  const size = SIZE * horseScale(editor);
  editor.run(
    () => {
      editor.deleteShapes(pageHorses(editor).map((h) => h.id));
      editor.createShapes(
        runners.map((r) => ({
          type: "horse" as const,
          x: at[r.number - 1]!.x - size / 2,
          y: at[r.number - 1]!.y - size / 2,
          props: { number: r.number, name: r.name, jockey: r.jockey, horseCountry: r.horseCountry ?? "", jockeyCountry: r.jockeyCountry ?? "", bg: "", fg: "", edge: "", size },
        })),
      );
    },
    { ignoreShapeLock: true },
  );
  // The course is big and the horses are to scale: show the field.
  if (runners.length) {
    const field = Box.Common(pageHorses(editor).map((h) => editor.getShapePageBounds(h.id)!));
    editor.zoomToBounds(field.expandBy(40 * horseScale(editor)), { animation: { duration: 300 } });
  }
}

const select = "h-10 w-full border border-band-alt bg-background px-2 text-base text-ink focus:border-royal";
const small = "grid size-8 cursor-pointer place-items-center text-ink hover:bg-band";

function NationSelect({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  return (
    <select className={select} value={value} onChange={(e) => onChange(e.currentTarget.value)}>
      <option value="">ไม่ระบุ</option>
      {NATIONS.map(([code, th]) => (
        <option key={code} value={code}>
          {th} ({code})
        </option>
      ))}
    </select>
  );
}

/** Edit one horse. Taking a number another horse has swaps the two. */
function HorseForm({ horse, onDone }: { horse: HorseShape; onDone: () => void }) {
  const editor = useEditor();
  const [p, setP] = useState(horse.props);
  const [own, setOwn] = useState(isHex(horse.props.bg));
  const scheme = horseSettings(editor);
  const base = schemeColors(scheme.numberScheme, p.number, pageHorses(editor).length);
  const set = (change: Partial<HorseProps>) => setP({ ...p, ...change });
  const valid = Number.isInteger(p.number) && p.number >= 1 && p.number <= 30;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    const props = { ...p, name: p.name.trim(), jockey: p.jockey.trim(), ...(own ? {} : { bg: "", fg: "", edge: "" }) };
    const other = pageHorses(editor).find((h) => h.id !== horse.id && h.props.number === p.number);
    editor.markHistoryStoppingPoint("edit horse");
    editor.run(
      () => {
        if (other) editor.updateShape({ id: other.id, type: "horse", props: { number: horse.props.number } });
        editor.updateShape({ id: horse.id, type: "horse", props });
      },
      { ignoreShapeLock: true },
    );
    onDone();
  }
  const colour = (label: string, key: "bg" | "fg" | "edge", fallback: string) => (
    <label className="grid justify-items-center gap-1 text-xs text-ink-muted">
      {label}
      <input type="color" aria-label={`สี${label}`} value={isHex(p[key]) ? p[key] : fallback} onChange={(e) => set({ [key]: e.currentTarget.value.toUpperCase() })} className="h-8 w-12 cursor-pointer" />
    </label>
  );

  return (
    <form onSubmit={submit} aria-label={`แก้ไขม้าเบอร์ ${horse.props.number}`} className="grid gap-2 border-t border-band-alt bg-band/50 p-3">
      <Field label="เบอร์">
        <Input type="number" min={1} max={30} value={p.number} onChange={(e) => set({ number: Number(e.currentTarget.value) })} required />
      </Field>
      <Field label="ชื่อม้า">
        <Input value={p.name} maxLength={60} onChange={(e) => set({ name: e.currentTarget.value })} />
      </Field>
      <Field label="ประเทศม้า">
        <NationSelect value={p.horseCountry} onChange={(horseCountry) => set({ horseCountry })} />
      </Field>
      <Field label="จ็อกกี้">
        <Input value={p.jockey} maxLength={60} onChange={(e) => set({ jockey: e.currentTarget.value })} />
      </Field>
      <Field label="ประเทศจ็อกกี้">
        <NationSelect value={p.jockeyCountry} onChange={(jockeyCountry) => set({ jockeyCountry })} />
      </Field>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={own} onChange={(e) => setOwn(e.currentTarget.checked)} className="accent-royal" />
        ใช้สีเบอร์ของตัวเอง
      </label>
      {own && (
        <div className="flex gap-3">
          {colour("พื้น", "bg", base.bg)}
          {colour("ตัวเลข", "fg", base.fg)}
          {colour("ขอบ", "edge", base.edge)}
        </div>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={!valid}>
          บันทึก
        </Button>
        <Button type="button" variant="plain" onClick={onDone}>
          ยกเลิก
        </Button>
      </div>
    </form>
  );
}

/** Read a compact race file and offer its races. */
function ImportBox() {
  const editor = useEditor();
  const [races, setRaces] = useState<CompactRace[] | null>(null);
  const [pick, setPick] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function read(e: ChangeEvent<HTMLInputElement>) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    setRaces(null);
    setError(null);
    if (!file) return;
    try {
      const parsed = compactFile.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) return setError("ไฟล์นี้ไม่ใช่ compact JSON ของ broadcast");
      setRaces(parsed.data.races);
      setPick(0);
    } catch {
      setError("อ่านไฟล์ JSON ไม่ได้");
    }
  }

  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-sm font-medium text-ink">
        นำเข้าจาก compact JSON
        <input type="file" accept=".json,application/json" onChange={read} className="text-sm text-ink-muted file:mr-2 file:cursor-pointer file:border file:border-band-alt file:bg-background file:px-3 file:py-1" />
      </label>
      {error && (
        <p role="alert" className="border-l-4 border-royal bg-band px-3 py-2 text-sm text-ink">
          {error}
        </p>
      )}
      {races && (
        <>
          <select aria-label="เรซในไฟล์" className={select} value={pick} onChange={(e) => setPick(Number(e.currentTarget.value))}>
            {races.map((r, i) => (
              <option key={i} value={i}>
                {[r.course, r.name].filter(Boolean).join(" · ") || `เรซ ${i + 1}`} ({r.runners.length} ตัว)
              </option>
            ))}
          </select>
          <Button
            type="button"
            onClick={() => {
              importRace(editor, races[pick]!);
              setRaces(null);
            }}
          >
            นำเข้า (แทนม้าเดิม)
          </Button>
        </>
      )}
    </div>
  );
}

/** The page's runners: settings, import and the list. View-only members just see the list. */
function HorsePanel() {
  const editor = useEditor();
  const readonly = useReadonly();
  const horses = useValue("page horses", () => pageHorses(editor), [editor]);
  const settings = useValue("horse settings", () => horseSettings(editor), [editor]);
  const [editing, setEditing] = useState<string | null>(null);

  const setSetting = (change: Partial<HorseSettings>) => {
    const page = editor.getCurrentPage();
    editor.markHistoryStoppingPoint("horse settings");
    editor.updatePage({ id: page.id, meta: { ...page.meta, ...change } });
  };
  /** Resize every horse on the page round its own centre, and set the size for new ones. */
  function resize(horseSize: number) {
    const page = editor.getCurrentPage();
    const size = SIZE * horseSize;
    editor.markHistoryStoppingPoint("horse size");
    editor.run(
      () => {
        editor.updatePage({ id: page.id, meta: { ...page.meta, horseSize } });
        editor.updateShapes(
          pageHorses(editor).map((h) => ({ id: h.id, type: "horse" as const, x: h.x + (h.props.size - size) / 2, y: h.y + (h.props.size - size) / 2, props: { size } })),
        );
      },
      { ignoreShapeLock: true },
    );
  }
  function add() {
    const number = Math.max(0, ...horses.map((h) => h.props.number)) + 1;
    if (number > 30) return;
    const at = stalls(editor, number)[number - 1]!;
    editor.markHistoryStoppingPoint("add horse");
    const size = SIZE * settings.horseSize;
    editor.createShape({ type: "horse", x: at.x - size / 2, y: at.y - size / 2, props: { number, size } });
    setEditing(pageHorses(editor).find((h) => h.props.number === number)!.id);
  }
  /** Select a horse and bring it, with the horses round it, to a readable size in the middle. */
  function show(h: HorseShape) {
    editor.select(h.id);
    const c = editor.getShapePageBounds(h.id)!.center;
    const k = h.props.size / SIZE;
    editor.zoomToBounds(new Box(c.x - 125 * k, c.y - 80 * k, 250 * k, 160 * k), { animation: { duration: 300 } });
  }

  // The panel starts below the site header, room bar and board menu, so a fixed vh offset cut off its bottom
  // (the "เพิ่มม้า" button) behind the board's edge: fit it to the space actually left under it.
  const panel = useRef<HTMLElement>(null);
  const [maxHeight, setMaxHeight] = useState<number>();
  useLayoutEffect(() => {
    const fit = () => setMaxHeight(Math.max(160, window.innerHeight - panel.current!.getBoundingClientRect().top - 8));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  return (
    <aside ref={panel} style={{ maxHeight }} aria-label="ม้า" className="absolute top-full left-0 mt-1 w-80 max-w-[calc(100vw-1rem)] overflow-x-hidden overflow-y-auto border border-band-alt bg-background shadow-md">
      {!readonly && (
        <div className="grid grid-cols-1 gap-3 border-b border-band-alt p-3">
          <div className="grid grid-cols-2 gap-2 [&>*]:min-w-0">
            <Field label="สีเบอร์">
              <select className={select} value={settings.numberScheme} onChange={(e) => setSetting({ numberScheme: e.currentTarget.value as NumberScheme })}>
                {NUMBER_SCHEMES.map((s) => (
                  <option key={s} value={s}>
                    {SCHEME_TH[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="ป้ายชื่อ">
              <select className={select} value={settings.labels} onChange={(e) => setSetting({ labels: e.currentTarget.value as LabelMode })}>
                {(Object.keys(LABEL_TH) as LabelMode[]).map((m) => (
                  <option key={m} value={m}>
                    {LABEL_TH[m]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <fieldset className="flex flex-wrap gap-x-4 gap-y-1">
            <legend className="mb-1 text-sm font-medium text-ink">ป้ายชื่ออยู่ด้าน</legend>
            {(Object.keys(SIDE_TH) as LabelSide[]).map((side) => (
              <label key={side} className="flex items-center gap-2 text-sm text-ink">
                <input type="radio" name="label-side" checked={settings.side === side} onChange={() => setSetting({ side })} className="accent-royal" />
                {SIDE_TH[side]}
              </label>
            ))}
          </fieldset>
          <label className="grid gap-1 text-sm font-medium text-ink">
            ขนาดม้า {Math.round(settings.horseSize * 100)}%
            <input
              type="range"
              min={50}
              max={MAX_HORSE_SIZE * 100}
              step={25}
              value={Math.round(settings.horseSize * 100)}
              onChange={(e) => resize(Number(e.currentTarget.value) / 100)}
              className="accent-royal"
            />
          </label>
          <label className="grid gap-1 text-sm font-medium text-ink">
            ขนาดป้ายชื่อ {Math.round(settings.labelSize * 100)}%
            <input
              type="range"
              min={50}
              max={300}
              step={10}
              value={Math.round(settings.labelSize * 100)}
              onChange={(e) => setSetting({ labelSize: Number(e.currentTarget.value) / 100 })}
              className="accent-royal"
            />
          </label>
          <fieldset className="flex flex-wrap gap-x-4 gap-y-1">
            <legend className="mb-1 text-sm font-medium text-ink">ป้ายชื่อแสดง</legend>
            {SHOW.map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={settings[key]} onChange={(e) => setSetting({ [key]: e.currentTarget.checked })} className="accent-royal" />
                {label}
              </label>
            ))}
          </fieldset>
          <ImportBox />
        </div>
      )}
      <ol aria-label="รายชื่อม้า">
        {horses.map((h) => {
          const c = colorsOf(h.props, settings.numberScheme, horses.length);
          return (
            <li key={h.id} className="border-b border-band-alt last:border-b-0">
              <div className="flex items-center">
                <button type="button" onClick={() => show(h)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 py-2 text-left hover:bg-band">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full font-number text-sm font-bold tracking-tighter" style={{ background: c.bg, color: c.fg, border: `2px solid ${c.edge}` }}>
                    {h.props.number}
                  </span>
                  <span className="grid min-w-0">
                    <span className="flex items-center gap-1 truncate font-display font-semibold text-ink">
                      <Flag code={h.props.horseCountry} />
                      {h.props.name || "(ยังไม่มีชื่อ)"}
                    </span>
                    {h.props.jockey && (
                      <span className="flex items-center gap-1 truncate font-display text-xs text-ink-muted">
                        <Flag code={h.props.jockeyCountry} />
                        {h.props.jockey}
                      </span>
                    )}
                  </span>
                </button>
                {!readonly && (
                  <>
                    <button type="button" className={small} title="แก้ไข" aria-label={`แก้ไขเบอร์ ${h.props.number}`} onClick={() => setEditing(editing === h.id ? null : h.id)}>
                      <TldrawUiIcon icon="edit" label="แก้ไข" small />
                    </button>
                    <button
                      type="button"
                      className={small}
                      title="ลบ"
                      aria-label={`ลบเบอร์ ${h.props.number}`}
                      onClick={() => {
                        editor.markHistoryStoppingPoint("remove horse");
                        editor.run(() => editor.deleteShapes([h.id]), { ignoreShapeLock: true });
                      }}
                    >
                      <TldrawUiIcon icon="trash" label="ลบ" small />
                    </button>
                  </>
                )}
              </div>
              {editing === h.id && <HorseForm key={h.id} horse={h} onDone={() => setEditing(null)} />}
            </li>
          );
        })}
      </ol>
      {horses.length === 0 && <p className="p-3 text-sm text-ink-muted">ยังไม่มีม้าในหน้านี้</p>}
      {!readonly && horses.length < 30 && (
        <div className="border-t border-band-alt p-3">
          <Button type="button" variant="plain" className="w-full" onClick={add}>
            เพิ่มม้า
          </Button>
        </div>
      )}
    </aside>
  );
}

/** The "ม้า" button in the top-left menu, opening the horse panel under it. */
export function HorseButton({ className }: { className: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} data-on={open} aria-expanded={open} title="ม้า" aria-label="ม้า" onClick={() => setOpen(!open)}>
        <span className="font-display text-base font-semibold">ม้า</span>
      </button>
      {open && <HorsePanel />}
    </>
  );
}
