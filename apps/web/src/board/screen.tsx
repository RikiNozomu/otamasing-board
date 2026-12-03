import { SCREEN_ID } from "@board/shared/board";
import { useState } from "react";
import {
  atom,
  Box,
  type Computed,
  computed,
  createShapeId,
  type Editor,
  HTMLContainer,
  Rectangle2d,
  react,
  resizeBox,
  ShapeUtil,
  StateNode,
  T,
  type TLPageId,
  type TLResizeInfo,
  type TLShape,
  type TLShapeId,
  uniqueId,
  useEditor,
  useReadonly,
  useValue,
  type Vec,
} from "tldraw";

declare module "tldraw" {
  interface TLGlobalShapePropsMap {
    screen: { w: number; h: number };
  }
}
export type ScreenShape = TLShape<"screen">;
/**
 * What the presentation link shows, on air or paused: `meta.show` on one screen of the room ("on" or "off"); none
 * of the others has it. Off shows the backdrop instead of the board.
 */
type Show = "on" | "off";
// null, not a missing key, takes a screen off the air: tldraw merges `meta` on update.
const showOf = (s: ScreenShape) => (s.meta as { show?: Show | null }).show ?? undefined;

/** Whether this person may draw, move, switch or remove screens: the owner, or everyone when the owner allows it. */
export const $canFrame = atom("can frame", false);

/** Board pixels a metre, as courses are drawn: a screen's size is shown in metres. */
const PX_PER_M = 8;

/**
 * A presentation screen: a 16:9 outline on the board, sized freely (its aspect stays), one a page. Hidden in the
 * presentation view itself. Ids start with SCREEN_ID, so the server knows a screen by its id.
 */
export class ScreenShapeUtil extends ShapeUtil<ScreenShape> {
  static override type = "screen" as const;
  static override props = { w: T.positiveNumber, h: T.positiveNumber };

  getDefaultProps(): ScreenShape["props"] {
    return { w: 1920, h: 1080 };
  }
  getGeometry(shape: ScreenShape) {
    return new Rectangle2d({ width: shape.props.w, height: shape.props.h, isFilled: false });
  }
  override isAspectRatioLocked() {
    return true;
  }
  override hideRotateHandle() {
    return true;
  }
  override canEdit() {
    return false;
  }
  override onResize(shape: ScreenShape, info: TLResizeInfo<ScreenShape>) {
    return resizeBox(shape, info);
  }
  component(shape: ScreenShape) {
    return <ScreenOutline shape={shape} />;
  }
  getIndicatorPath(shape: ScreenShape) {
    const p = new Path2D();
    p.rect(0, 0, shape.props.w, shape.props.h);
    return p;
  }
}

const SHOW_TH: Record<Show, string> = { on: " · กำลังนำเสนอ", off: " · ปิดจอชั่วคราว" };

function ScreenOutline({ shape }: { shape: ScreenShape }) {
  const editor = useEditor();
  const zoom = useValue("zoom", () => editor.getZoomLevel(), [editor]);
  const show = showOf(shape);
  return (
    <HTMLContainer>
      <div
        className={`pointer-events-none absolute inset-0 border-navy ${show === "on" ? "border-solid" : "border-dashed"}`}
        style={{ width: shape.props.w, height: shape.props.h, borderWidth: (show === "on" ? 4 : 2) / zoom }}
      />
      <span
        className="pointer-events-none absolute left-0 bg-navy px-[0.5em] py-[0.15em] font-display font-semibold whitespace-nowrap text-white"
        style={{ bottom: "100%", fontSize: 13 / zoom }}
      >
        จอนำเสนอ{show && SHOW_TH[show]}
        {shape.isLocked && " · ล็อก"}
      </span>
    </HTMLContainer>
  );
}

const screensOf = new WeakMap<Editor, Computed<ScreenShape[]>>();
/** Every screen in the room, on every page. */
export function getScreens(editor: Editor) {
  let all = screensOf.get(editor);
  if (!all) {
    const shapes = editor.store.query.records("shape");
    all = computed("screens", () => shapes.get().filter((s): s is ScreenShape => s.type === "screen"));
    screensOf.set(editor, all);
  }
  return all.get();
}

/** The screen the presentation link is on (showing it, or paused), if any. */
export function liveScreen(editor: Editor) {
  const screen = getScreens(editor).find((s) => showOf(s));
  return screen && { screen, on: showOf(screen) === "on" };
}

/** A page's screen. */
export function pageScreen(editor: Editor, pageId: TLPageId = editor.getCurrentPageId()) {
  return getScreens(editor).find((s) => editor.getAncestorPageId(s) === pageId);
}

const isScreen = (s: TLShape) => s.type === "screen" || s.id.startsWith(SCREEN_ID);

/** Stop this person changing a screen when they may not; the server refuses it too. Returns the cleanup. */
export function guardScreen(editor: Editor) {
  const offChange = editor.sideEffects.registerBeforeChangeHandler("shape", (prev, next, source) => (source === "user" && isScreen(next) && !$canFrame.get() ? prev : next));
  const offDelete = editor.sideEffects.registerBeforeDeleteHandler("shape", (shape, source) => (source === "user" && isScreen(shape) && !$canFrame.get() ? false : undefined));
  return () => {
    offChange();
    offDelete();
  };
}

/**
 * Put the presentation on `screen`, or pause it (the backdrop instead of the board) when it is already showing it.
 * Kept out of undo: it is a switch, not an edit.
 */
export function toggleShow(editor: Editor, screen: ScreenShape) {
  const show: Show = showOf(screen) === "on" ? "off" : "on";
  editor.run(
    () =>
      editor.updateShapes(
        getScreens(editor)
          .filter((s) => s.id === screen.id || showOf(s))
          .map((s) => ({ id: s.id, type: "screen" as const, meta: { show: s.id === screen.id ? show : null } })),
      ),
    { history: "ignore", ignoreShapeLock: true },
  );
}

/** Draw a page's screen, in place of the one it has: it keeps that one's place on the air, or goes on air when nothing is. */
function drawScreen(editor: Editor, box: Box) {
  const old = pageScreen(editor);
  const show = old ? showOf(old) : liveScreen(editor) ? undefined : "on";
  const id = createShapeId(`${SCREEN_ID.slice("shape:".length)}-${uniqueId()}`);
  editor.run(
    () => {
      if (old) editor.deleteShapes([old.id]);
      editor.createShape({ id, type: "screen", x: box.x, y: box.y, props: { w: box.w, h: box.h }, meta: show ? { show } : {} });
    },
    { ignoreShapeLock: true },
  );
  return id;
}

/** The 16:9 box from `a` towards `b`, as wide as the drag needs either way. */
function box169(a: Vec, b: Vec) {
  const w = Math.max(Math.abs(b.x - a.x), (Math.abs(b.y - a.y) * 16) / 9, 1);
  const h = (w * 9) / 16;
  return new Box(b.x < a.x ? a.x - w : a.x, b.y < a.y ? a.y - h : a.y, w, h);
}

/** The screen tool: drag out a screen, always 16:9; a click puts down one most of the view's size. */
export class ScreenTool extends StateNode {
  static override id = "screen";
  private from: Vec | null = null;
  private drawn: TLShapeId | null = null;

  override onEnter() {
    this.editor.setCursor({ type: "cross", rotation: 0 });
  }
  override onExit() {
    this.from = this.drawn = null;
  }
  override onPointerDown() {
    this.from = this.editor.inputs.getCurrentPagePoint().clone();
  }
  override onPointerMove() {
    if (!this.from || !this.editor.inputs.getIsDragging()) return;
    const box = box169(this.from, this.editor.inputs.getCurrentPagePoint());
    if (!this.drawn) {
      this.editor.markHistoryStoppingPoint("draw screen");
      this.drawn = drawScreen(this.editor, box);
    } else this.editor.updateShape({ id: this.drawn, type: "screen", x: box.x, y: box.y, props: { w: box.w, h: box.h } });
  }
  override onPointerUp() {
    if (!this.from) return;
    let id = this.drawn;
    if (!id) {
      const view = this.editor.getViewportPageBounds();
      const w = Math.min(view.w, (view.h * 16) / 9) * 0.8;
      this.editor.markHistoryStoppingPoint("draw screen");
      id = drawScreen(this.editor, new Box(this.from.x - w / 2, this.from.y - (w * 9) / 32, w, (w * 9) / 16));
    }
    this.from = this.drawn = null;
    this.editor.setCurrentTool("select");
    this.editor.select(id);
  }
  override onCancel() {
    this.editor.setCurrentTool("select");
  }
}

/** The presentation view's camera: the screen on air fills the window. Returns the cleanup. */
export function followScreen(editor: Editor) {
  return react("follow screen", () => {
    editor.getViewportScreenBounds(); // again when the window changes size
    const live = liveScreen(editor);
    if (!live?.on) return; // the backdrop covers the board
    const page = editor.getAncestorPageId(live.screen)!;
    if (page !== editor.getCurrentPageId()) editor.setCurrentPage(page);
    const bounds = editor.getShapePageBounds(live.screen);
    if (bounds) editor.zoomToBounds(Box.From(bounds), { inset: 0, force: true });
  });
}

const item = "flex h-10 w-full cursor-pointer items-center px-3 text-left text-sm text-ink hover:bg-band disabled:cursor-default disabled:opacity-40";

/**
 * In the board's top-left bar, for whoever may change screens: "จอ" opens this page's screen menu, and a number for
 * each page puts the presentation on that page's screen, or pauses it when it is already on.
 */
export function ScreenButton({ className }: { className: string }) {
  const editor = useEditor();
  const readonly = useReadonly();
  const canFrame = useValue("can frame", () => $canFrame.get(), []);
  const screen = useValue("page screen", () => pageScreen(editor), [editor]);
  const pages = useValue(
    "page screens",
    () => {
      const live = liveScreen(editor);
      const current = editor.getCurrentPageId();
      return editor.getPages().map((p, i) => {
        const s = pageScreen(editor, p.id);
        const state = !s ? "none" : live?.screen.id === s.id ? (live.on ? "on" : "off") : "idle";
        return { id: p.id, n: i + 1, name: p.name, screen: s, state, current: p.id === current } as const;
      });
    },
    [editor],
  );
  const [open, setOpen] = useState(false);
  if (readonly || !canFrame) return null;
  const run = (fn: () => void) => () => {
    fn();
    setOpen(false);
  };
  const TITLE = {
    none: (n: number) => `หน้า ${n} ยังไม่มีจอ`,
    idle: (n: number) => `นำเสนอจอหน้า ${n}`,
    on: (n: number) => `กำลังนำเสนอจอหน้า ${n} กดเพื่อปิดจอชั่วคราว`,
    off: (n: number) => `จอหน้า ${n} ปิดชั่วคราวอยู่ (หน้านำเสนอเป็นฉากหลัง) กดเพื่อนำเสนอต่อ`,
  } as const;
  return (
    <>
      <button type="button" className={className} data-on={open} aria-expanded={open} title="จอนำเสนอของหน้านี้" aria-label="จอ" onClick={() => setOpen(!open)}>
        <span className="font-display text-base font-semibold">จอ</span>
      </button>
      {pages.map((p) => {
        const title = `${TITLE[p.state](p.n)} (${p.name})`;
        return (
          <button
            key={p.id}
            type="button"
            className={`${className} relative data-[state=off]:bg-band data-[state=on]:bg-navy data-[state=on]:text-white`}
            data-state={p.state}
            aria-pressed={p.state === "on"}
            disabled={!p.screen}
            title={title}
            aria-label={title}
            onClick={() => p.screen && toggleShow(editor, p.screen)}
          >
            <span className={`font-display text-base ${p.current ? "font-bold underline underline-offset-4" : "font-semibold"}`}>{p.n}</span>
            {p.state !== "none" && p.state !== "idle" && (
              <span aria-hidden="true" className={`absolute top-1 right-1 size-1.5 rounded-full ${p.state === "on" ? "bg-brand-yellow" : "bg-ink-muted"}`} />
            )}
          </button>
        );
      })}
      {open && (
        <div role="menu" aria-label="จอนำเสนอของหน้านี้" className="absolute top-full left-0 mt-1 w-60 border border-band-alt bg-background py-1 shadow-md">
          {!screen ? (
            <button type="button" role="menuitem" className={item} onClick={run(() => editor.setCurrentTool("screen"))}>
              วาดจอ (16:9)
            </button>
          ) : (
            <>
              <button type="button" role="menuitem" className={item} onClick={run(() => editor.zoomToBounds(editor.getShapePageBounds(screen)!, { animation: { duration: 300 } }))}>
                ไปที่จอ
              </button>
              <button type="button" role="menuitem" className={item} onClick={run(() => editor.toggleLock([screen.id]))}>
                {screen.isLocked ? "ปลดล็อกจอ (ย้าย/ปรับขนาดได้)" : "ล็อกจอ"}
              </button>
              <button
                type="button"
                role="menuitem"
                className={item}
                onClick={run(() => {
                  editor.markHistoryStoppingPoint("remove screen");
                  editor.run(() => editor.deleteShapes([screen.id]), { ignoreShapeLock: true });
                })}
              >
                ลบจอ
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}

/** The selected screen's size, on the right: width in metres (16:9 kept, centre stays), or fit to the view. */
export function ScreenPanel() {
  const editor = useEditor();
  const canFrame = useValue("can frame", () => $canFrame.get(), []);
  const screen = useValue(
    "selected screen",
    () => {
      const [only, ...rest] = editor.getSelectedShapes();
      return only?.type === "screen" && rest.length === 0 ? (only as ScreenShape) : undefined;
    },
    [editor],
  );
  if (!screen || !canFrame) return null;
  const resize = (w: number) => {
    const { x, y, props } = screen;
    const h = (w * 9) / 16;
    editor.updateShape({ id: screen.id, type: "screen", x: x + (props.w - w) / 2, y: y + (props.h - h) / 2, props: { w, h } });
  };
  const metres = Math.round(screen.props.w / PX_PER_M);
  return (
    <aside aria-label="ขนาดจอ" className="pointer-events-auto m-2 grid w-60 gap-2 border border-band-alt bg-background p-3 text-sm shadow-md">
      <span className="font-display text-base font-semibold text-navy">จอนำเสนอ (16:9)</span>
      <label className="grid gap-1 text-xs text-ink-muted">
        กว้าง {metres} ม. × สูง {Math.round((metres * 9) / 16)} ม.
        <input
          type="range"
          min={20}
          max={2000}
          step={10}
          value={Math.min(2000, Math.max(20, metres))}
          onPointerDown={() => editor.markHistoryStoppingPoint("resize screen")}
          onChange={(e) => resize(Number(e.currentTarget.value) * PX_PER_M)}
          className="accent-royal"
        />
      </label>
      <label className="flex items-center justify-between gap-2 text-xs text-ink-muted">
        กว้าง (ม.)
        <input
          type="number"
          min={1}
          value={metres}
          onChange={(e) => {
            const m = Number(e.currentTarget.value);
            if (m >= 1) resize(m * PX_PER_M);
          }}
          className="h-8 w-24 border border-band-alt bg-background px-2 text-sm text-ink"
        />
      </label>
      <button
        type="button"
        className="h-8 cursor-pointer border border-band-alt text-sm hover:bg-band"
        onClick={() => {
          const view = editor.getViewportPageBounds();
          const w = Math.min(view.w, (view.h * 16) / 9) * 0.8;
          editor.markHistoryStoppingPoint("fit screen");
          editor.updateShape({ id: screen.id, type: "screen", x: view.center.x - w / 2, y: view.center.y - (w * 9) / 32, props: { w, h: (w * 9) / 16 } });
        }}
      >
        พอดีกับที่เห็นอยู่
      </button>
    </aside>
  );
}

/** The screen tool's toolbar icon: a TV. */
export function TvIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="5.5" width="19" height="12" rx="1.5" />
      <path d="M8 21h8M12 17.5V21M8.5 2.5 12 5.5l3.5-3" />
    </svg>
  );
}
