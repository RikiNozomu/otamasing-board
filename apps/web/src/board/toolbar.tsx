import { type CSSProperties, type ReactNode, useState } from "react";
import {
  DefaultFillStyle,
  DefaultPageMenu,
  DefaultSizeStyle,
  type Editor,
  PORTRAIT_BREAKPOINT,
  type TLComponents,
  type TLShape,
  TldrawUiIcon,
  useBreakpoint,
  useEditor,
  useIsToolSelected,
  useReadonly,
  useRelevantStyles,
  useTools,
  useTranslation,
  useValue,
} from "tldraw";
import { CourseBar } from "./course";
import { HorseButton, HorseLabels } from "./horse";
import { $canFrame, ScreenButton, ScreenPanel } from "./screen";
import { isHex, nextColors, type ShapeColors } from "./shapes";

/** Drawing colours: the design system's plus a few for marking up races. No red: red is the G1 badge's. */
export const SWATCHES = ["#000000", "#FFFFFF", "#0A056B", "#2F6FE0", "#2FA4E7", "#2E9E5B", "#FFED0D", "#EFD179", "#F28C28", "#7B3FBF", "#E35DA8", "#8A8FA8"];

const EDIT_TOOLS = ["select", "hand", "draw", "eraser", "laser", "text", "rectangle", "ellipse", "triangle", "arrow", "line"];
/** The screen tool, for whoever may place presentation screens. */
const FRAME_TOOLS = [...EDIT_TOOLS, "screen"];
const VIEW_TOOLS = ["select", "hand", "laser"];
const IDLE_TOOLS = ["select", "hand", "laser", "eraser", "screen"];
const SIZES = [
  ["s", "บาง"],
  ["m", "กลาง"],
  ["l", "หนา"],
  ["xl", "หนามาก"],
] as const;

function Icon({ icon, label }: { icon: string; label: string }) {
  return <TldrawUiIcon icon={icon} label={label} small />;
}

const btn =
  "grid size-10 cursor-pointer place-items-center text-ink hover:bg-band disabled:cursor-default disabled:opacity-30 data-[on=true]:bg-navy data-[on=true]:text-white";

function ToolButton({ id }: { id: string }) {
  const tools = useTools();
  const msg = useTranslation();
  const tool = tools[id];
  const on = useIsToolSelected(tool);
  if (!tool) return null;
  const label = msg(tool.label) + (tool.kbd ? ` (${tool.kbd.toUpperCase()})` : "");
  return (
    <button type="button" className={btn} data-on={on} title={label} aria-label={label} aria-pressed={on} onClick={() => tool.onSelect("toolbar")}>
      {typeof tool.icon === "string" ? <Icon icon={tool.icon} label={label} /> : tool.icon}
    </button>
  );
}

/**
 * The tool bar along the bottom. View-only members keep the pointer, hand and laser. The style panel sits
 * just above it; on phones it opens from a button in the bar.
 */
function BoardToolbar() {
  const readonly = useReadonly();
  const narrow = useBreakpoint() < PORTRAIT_BREAKPOINT.TABLET_SM;
  const [styles, setStyles] = useState(false);
  const editor = useEditor();
  const canFrame = useValue("can frame", () => $canFrame.get(), []);
  // On wider screens the panel shows while there is something to style (a selection or a drawing tool) or to unlock.
  const styling = useValue("styling", () => editor.getSelectedShapeIds().length > 0 || !IDLE_TOOLS.includes(editor.getCurrentToolId()) || lockedShapeIds(editor).length > 0, [editor]);
  return (
    <div className="pointer-events-auto relative">
      {(narrow ? styles : styling) && !readonly && (
        <div className={`absolute bottom-full ${narrow ? "right-0" : "left-1/2 -translate-x-1/2"}`}>
          <BoardStylePanel row={!narrow} />
        </div>
      )}
      <nav aria-label="เครื่องมือ" className="m-2 flex flex-wrap justify-center border border-band-alt bg-background shadow-md">
        {(readonly ? VIEW_TOOLS : canFrame ? FRAME_TOOLS : EDIT_TOOLS).map((id) => (
          <ToolButton key={id} id={id} />
        ))}
        {narrow && !readonly && (
          <button type="button" className={btn} data-on={styles} aria-pressed={styles} title="สีและรูปแบบ" aria-label="สีและรูปแบบ" onClick={() => setStyles(!styles)}>
            <Icon icon="color" label="สีและรูปแบบ" />
          </button>
        )}
      </nav>
    </div>
  );
}

/** Undo, redo and the pages of the room, top left. */
function BoardMenu() {
  const editor = useEditor();
  const readonly = useReadonly();
  const canUndo = useValue("can undo", () => editor.getCanUndo(), [editor]);
  const canRedo = useValue("can redo", () => editor.getCanRedo(), [editor]);
  const pageN = useValue("page number", () => editor.getPages().findIndex((p) => p.id === editor.getCurrentPageId()) + 1, [editor]);
  return (
    <div className="pointer-events-auto relative flex items-center border-r border-b border-band-alt bg-background" style={{ "--page-n": `"${pageN}"` } as CSSProperties}>
      {!readonly && (
        <>
          <button type="button" className={btn} title="ย้อนกลับ (Ctrl+Z)" aria-label="ย้อนกลับ" disabled={!canUndo} onClick={() => editor.undo()}>
            <Icon icon="undo" label="ย้อนกลับ" />
          </button>
          <button type="button" className={btn} title="ทำซ้ำ (Ctrl+Shift+Z)" aria-label="ทำซ้ำ" disabled={!canRedo} onClick={() => editor.redo()}>
            <Icon icon="redo" label="ทำซ้ำ" />
          </button>
        </>
      )}
      <DefaultPageMenu />
      <HorseButton className={`${btn} w-auto px-3`} />
      <ScreenButton className={`${btn} w-auto px-3`} />
    </div>
  );
}

/** The colour (or "no colour") all of these shapes share, else undefined. */
function shared(shapes: TLShape[], key: keyof ShapeColors) {
  const values = new Set(shapes.map((s) => (s.meta as ShapeColors)[key] ?? ""));
  return values.size === 1 ? [...values][0] : undefined;
}

// A navy frame round the picked swatch. `!`: tldraw's stylesheet sets `outline: none` on everything inside its container.
const PICKED = "outline-2! outline-offset-1! outline-navy!";

function Swatches({ label, value, allowNone, onPick }: { label: string; value: string | undefined; allowNone?: boolean; onPick: (hex: string | null) => void }) {
  return (
    <fieldset className="grid gap-1">
      <legend className="mb-1 text-xs text-ink-muted">{label}</legend>
      <div className="grid grid-cols-7 gap-1">
        {allowNone && (
          <button
            type="button"
            title="ไม่มีสี"
            aria-label={`${label}: ไม่มีสี`}
            aria-pressed={value === ""}
            onClick={() => onPick(null)}
            className="size-6 cursor-pointer border border-band-alt bg-[linear-gradient(135deg,transparent_45%,#8A8FA8_45%,#8A8FA8_55%,transparent_55%)] aria-pressed:outline-2! aria-pressed:outline-offset-1! aria-pressed:outline-navy!"
          />
        )}
        {SWATCHES.map((hex) => (
          <button
            key={hex}
            type="button"
            title={hex}
            aria-label={`${label} ${hex}`}
            aria-pressed={value?.toUpperCase() === hex}
            onClick={() => onPick(hex)}
            className="size-6 cursor-pointer border border-band-alt aria-pressed:outline-2! aria-pressed:outline-offset-1! aria-pressed:outline-navy!"
            style={{ background: hex }}
          />
        ))}
        <label title="เลือกสีเอง" className={`relative size-6 cursor-pointer border border-band-alt bg-[conic-gradient(#FFED0D,#2E9E5B,#2FA4E7,#7B3FBF,#E35DA8,#F28C28,#FFED0D)] ${isHex(value) && !SWATCHES.includes(value.toUpperCase()) ? PICKED : ""}`}>
          <span className="sr-only">{label}: เลือกสีเอง</span>
          <input
            type="color"
            className="absolute inset-0 cursor-pointer opacity-0"
            value={isHex(value) ? value : "#000000"}
            onChange={(e) => onPick(e.currentTarget.value.toUpperCase())}
          />
        </label>
      </div>
    </fieldset>
  );
}

function Section({ children }: { children: ReactNode }) {
  return <div className="grid gap-2 border-b border-band-alt p-3 last:border-b-0">{children}</div>;
}

/**
 * Colours, width, opacity and the arrange actions, top right. Applies to the selection, or to the next shapes
 * when nothing is selected.
 */
/** Locked shapes the panel can unlock. The course stays locked: it is changed from the course bar. The presentation frame has its own menu. */
function lockedShapeIds(editor: Editor) {
  return editor.getCurrentPageShapes().filter((s) => s.isLocked && s.type !== "course" && s.type !== "screen").map((s) => s.id);
}

function BoardStylePanel({ row }: { row?: boolean }) {
  const editor = useEditor();
  const readonly = useReadonly();
  const styles = useRelevantStyles();
  const selected = useValue("selected shapes", () => editor.getSelectedShapes(), [editor]);
  const next = useValue("next colours", () => nextColors.get(), []);
  const opacity = useValue("opacity", () => editor.getSharedOpacity(), [editor]);
  // Locking deselects a shape and a locked shape can't be clicked, so unlocking happens with nothing selected.
  const lockedIds = useValue("locked shapes", () => lockedShapeIds(editor), [editor]);
  if (readonly || !styles) return null;

  const has = selected.length > 0;
  const stroke = has ? shared(selected, "stroke") : (next.stroke ?? ""); // "" = tldraw's own black
  const fillStyle = styles.get(DefaultFillStyle);
  const fill = fillStyle?.type === "shared" && fillStyle.value === "none" ? "" : has ? shared(selected, "fill") : (next.fill ?? "");
  const size = styles.get(DefaultSizeStyle);
  const ids = selected.map((s) => s.id);

  function setColors(change: ShapeColors, drop?: keyof ShapeColors) {
    const merge = (meta: object) => {
      const out: Record<string, unknown> = { ...meta, ...change };
      if (drop) delete out[drop];
      return out;
    };
    if (has) {
      editor.markHistoryStoppingPoint("colour");
      editor.updateShapes(selected.map((s) => ({ id: s.id, type: s.type, meta: merge(s.meta) as TLShape["meta"] })));
    } else nextColors.set(merge(nextColors.get()) as ShapeColors);
  }

  function setFill(hex: string | null) {
    editor.run(() => {
      const value = hex ? "solid" : "none";
      if (has) editor.setStyleForSelectedShapes(DefaultFillStyle, value);
      editor.setStyleForNextShapes(DefaultFillStyle, value);
      if (hex) setColors({ fill: hex });
      else setColors({}, "fill");
    });
  }

  const act = (label: string, icon: string, fn: () => void) => (
    <button type="button" className={btn} title={label} aria-label={label} onClick={fn}>
      <Icon icon={icon} label={label} />
    </button>
  );

  return (
    <aside aria-label="สีและรูปแบบ" className={`pointer-events-auto m-2 border border-band-alt bg-background shadow-md ${row ? "flex w-max items-stretch [&>div]:w-64 [&>div]:content-start [&>div]:border-r [&>div]:border-b-0 [&>div:last-child]:border-r-0" : "w-64"}`}>
      <Section>
        <Swatches label="สีเส้น" value={stroke === "" ? "#000000" : stroke} onPick={(hex) => hex && setColors({ stroke: hex })} />
        {fillStyle && <Swatches label="สีพื้น" value={fill} allowNone onPick={setFill} />}
      </Section>
      <Section>
        {size && (
          <div role="radiogroup" aria-label="ความหนา" className="grid grid-cols-4">
            {SIZES.map(([value, label]) => {
              const on = size.type === "shared" && size.value === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  data-on={on}
                  className="h-8 cursor-pointer border border-band-alt text-sm hover:bg-band data-[on=true]:bg-navy data-[on=true]:text-white"
                  onClick={() =>
                    editor.run(() => {
                      if (has) editor.setStyleForSelectedShapes(DefaultSizeStyle, value);
                      editor.setStyleForNextShapes(DefaultSizeStyle, value);
                    })
                  }
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
        <label className="grid gap-1 text-xs text-ink-muted">
          ความทึบ {opacity.type === "shared" ? `${Math.round(opacity.value * 100)}%` : ""}
          <input
            type="range"
            min={10}
            max={100}
            step={10}
            value={opacity.type === "shared" ? Math.round(opacity.value * 100) : 100}
            onChange={(e) => {
              const v = Number(e.currentTarget.value) / 100;
              editor.run(() => {
                if (has) editor.setOpacityForSelectedShapes(v);
                editor.setOpacityForNextShapes(v);
              });
            }}
            className="accent-royal"
          />
        </label>
      </Section>
      {has && (
        <Section>
          <div className="flex flex-wrap">
            {act("ล็อก", "lock", () => editor.toggleLock(ids))}
            {act("ไว้หน้าสุด", "bring-to-front", () => editor.bringToFront(ids))}
            {act("ขึ้นหน้า 1 ชั้น", "bring-forward", () => editor.bringForward(ids))}
            {act("ลงหลัง 1 ชั้น", "send-backward", () => editor.sendBackward(ids))}
            {act("ไว้หลังสุด", "send-to-back", () => editor.sendToBack(ids))}
            {act("ทำสำเนา", "duplicate", () => editor.duplicateShapes(ids))}
            {act("ลบ", "trash", () => editor.deleteShapes(ids))}
          </div>
        </Section>
      )}
      {!has && lockedIds.length > 0 && (
        <Section>
          <div className="flex">{act(`ปลดล็อกทั้งหมด (${lockedIds.length})`, "unlock", () => editor.toggleLock(lockedIds))}</div>
        </Section>
      )}
    </aside>
  );
}

/** Our bars in tldraw's places; tldraw's own menus are hidden. */
export const boardComponents: TLComponents = {
  Toolbar: BoardToolbar,
  MenuPanel: BoardMenu,
  StylePanel: null, // the style panel sits above the tool bar
  SharePanel: ScreenPanel,
  TopPanel: CourseBar,
  MainMenu: null,
  HelpMenu: null,
  ActionsMenu: null,
  QuickActions: null,
  DebugPanel: null,
  Minimap: null,
  KeyboardShortcutsDialog: null,
  OnTheCanvas: HorseLabels,
};
