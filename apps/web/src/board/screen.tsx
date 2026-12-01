import { SCREEN_ID } from "@board/shared/board";
import { useState } from "react";
import { atom, Box, type Editor, HTMLContainer, Rectangle2d, react, resizeBox, ShapeUtil, T, type TLResizeInfo, type TLShape, type TLShapeId, useEditor, useReadonly, useValue } from "tldraw";

declare module "tldraw" {
  interface TLGlobalShapePropsMap {
    screen: { w: number; h: number };
  }
}
export type ScreenShape = TLShape<"screen">;
/** The room's one presentation frame. */
export const SCREEN = SCREEN_ID as TLShapeId;

/** Whether this person may place, move or remove the frame: the owner, or everyone when the owner allows it. */
export const $canFrame = atom("can frame", false);

/**
 * What the presentation link shows: a 16:9 outline on the board, 1920x1080 in shape, sized freely (its aspect
 * stays). Hidden in the presentation view itself.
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

function ScreenOutline({ shape }: { shape: ScreenShape }) {
  const editor = useEditor();
  const zoom = useValue("zoom", () => editor.getZoomLevel(), [editor]);
  return (
    <HTMLContainer>
      <div className="pointer-events-none absolute inset-0 border-dashed border-navy" style={{ width: shape.props.w, height: shape.props.h, borderWidth: 2 / zoom }} />
      <span
        className="pointer-events-none absolute left-0 bg-navy px-[0.5em] py-[0.15em] font-display font-semibold whitespace-nowrap text-white"
        style={{ bottom: "100%", fontSize: 13 / zoom }}
      >
        จอนำเสนอ{shape.isLocked && " · ล็อก"}
      </span>
    </HTMLContainer>
  );
}

/** Stop this person changing the frame when they may not; the server refuses it too. Returns the cleanup. */
export function guardScreen(editor: Editor) {
  const offChange = editor.sideEffects.registerBeforeChangeHandler("shape", (prev, next, source) =>
    source === "user" && next.id === SCREEN && !$canFrame.get() ? prev : next,
  );
  const offDelete = editor.sideEffects.registerBeforeDeleteHandler("shape", (shape, source) =>
    source === "user" && shape.id === SCREEN && !$canFrame.get() ? false : undefined,
  );
  return () => {
    offChange();
    offDelete();
  };
}

/** Put the frame down, locked, as big as most of the screen. */
function placeScreen(editor: Editor) {
  const view = editor.getViewportPageBounds();
  const w = Math.min(view.w, (view.h * 16) / 9) * 0.8;
  const h = (w * 9) / 16;
  editor.markHistoryStoppingPoint("place screen");
  editor.createShape({ id: SCREEN, type: "screen", x: view.center.x - w / 2, y: view.center.y - h / 2, isLocked: true, props: { w, h } });
}

/** Bring the frame from another page to this one, same size and lock, in the middle of the view. */
function moveScreenHere(editor: Editor, screen: ScreenShape) {
  const { w, h } = screen.props;
  const c = editor.getViewportPageBounds().center;
  editor.markHistoryStoppingPoint("move screen");
  editor.run(
    () => {
      editor.deleteShapes([screen.id]);
      editor.createShape({ id: screen.id, type: "screen", x: c.x - w / 2, y: c.y - h / 2, isLocked: screen.isLocked, props: { w, h } });
    },
    { ignoreShapeLock: true },
  );
}

/** The presentation view's camera: the frame fills the window, or the whole page without one. Returns the cleanup. */
export function followScreen(editor: Editor) {
  return react("follow screen", () => {
    editor.getViewportScreenBounds(); // again when the window changes size
    const screen = editor.getShape(SCREEN);
    if (screen && editor.getAncestorPageId(screen) !== editor.getCurrentPageId()) editor.setCurrentPage(editor.getAncestorPageId(screen)!);
    const bounds = screen ? editor.getShapePageBounds(screen) : editor.getCurrentPageBounds();
    if (bounds) editor.zoomToBounds(Box.From(bounds), { inset: 0, force: true });
  });
}

/** The frame's menu in the board's top-left bar, for whoever may change it. */
export function ScreenButton({ className }: { className: string }) {
  const editor = useEditor();
  const readonly = useReadonly();
  const canFrame = useValue("can frame", () => $canFrame.get(), []);
  const screen = useValue("screen", () => editor.getShape(SCREEN), [editor]);
  const elsewhere = useValue("screen elsewhere", () => !!screen && editor.getAncestorPageId(screen) !== editor.getCurrentPageId(), [editor, screen]);
  const [open, setOpen] = useState(false);
  if (readonly || !canFrame) return null;
  const item = "flex h-10 w-full cursor-pointer items-center px-3 text-left text-sm text-ink hover:bg-band";
  const run = (fn: () => void) => () => {
    fn();
    setOpen(false);
  };
  return (
    <>
      <button type="button" className={className} data-on={open} aria-expanded={open} title="กรอบจอนำเสนอ" aria-label="จอ" onClick={() => setOpen(!open)}>
        <span className="font-display text-base font-semibold">จอ</span>
      </button>
      {open && (
        <div role="menu" aria-label="กรอบจอนำเสนอ" className="absolute top-full left-0 mt-1 w-56 border border-band-alt bg-background py-1 shadow-md">
          {!screen ? (
            <button type="button" role="menuitem" className={item} onClick={run(() => placeScreen(editor))}>
              วางกรอบจอ (16:9)
            </button>
          ) : (
            <>
              {elsewhere && (
                <button type="button" role="menuitem" className={item} onClick={run(() => moveScreenHere(editor, screen as ScreenShape))}>
                  ย้ายกรอบจอมาหน้านี้
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className={item}
                onClick={run(() => {
                  if (elsewhere) editor.setCurrentPage(editor.getAncestorPageId(screen)!);
                  editor.zoomToBounds(editor.getShapePageBounds(screen)!, { animation: { duration: 300 } });
                })}
              >
                ไปที่กรอบจอ{elsewhere && ` (${editor.getPage(editor.getAncestorPageId(screen)!)?.name})`}
              </button>
              <button type="button" role="menuitem" className={item} onClick={run(() => editor.toggleLock([screen.id]))}>
                {screen.isLocked ? "ปลดล็อกกรอบจอ (ย้าย/ย่อขยายได้)" : "ล็อกกรอบจอ"}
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
                ลบกรอบจอ
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
