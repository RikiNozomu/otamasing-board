import { CourseShapeUtil } from "./course";
import { HorseShapeUtil } from "./horse";
import { ScreenShapeUtil } from "./screen";
import { ArrowShapeUtil, atom, DrawShapeUtil, type Editor, GeoShapeUtil, LineShapeUtil, TextShapeUtil, type TLShape } from "tldraw";

/**
 * Free colours. tldraw only knows its fixed named palette, so a shape's own colours live in
 * `meta.stroke` / `meta.fill` (hex) and replace the palette colour when it is drawn.
 */
export type ShapeColors = { stroke?: string; fill?: string };

const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = (v: unknown): v is string => typeof v === "string" && HEX.test(v);

/** The display values a shape's meta overrides; empty when it has no colours of its own. */
export function colorOverrides(shape: TLShape) {
  const { stroke, fill } = shape.meta as ShapeColors;
  return {
    ...(isHex(stroke) && { strokeColor: stroke, labelColor: stroke, color: stroke }),
    ...(isHex(fill) && { fillColor: fill, patternFillFallbackColor: fill }),
  };
}

const custom = { getCustomDisplayValues: (_editor: Editor, shape: TLShape) => colorOverrides(shape) } as never;

/** The shapes people draw, reading their colours from meta. Shared by the editor and the presentation view. */
export const boardShapeUtils = [
  GeoShapeUtil.configure(custom),
  DrawShapeUtil.configure(custom),
  LineShapeUtil.configure(custom),
  ArrowShapeUtil.configure(custom),
  TextShapeUtil.configure(custom),
  CourseShapeUtil,
  HorseShapeUtil,
  ScreenShapeUtil,
];

/** The colours the next drawn shape gets (the style panel with nothing selected). */
export const nextColors = atom<ShapeColors>("next shape colours", {});

/** Stamp the chosen colours on every shape this person draws. Returns the cleanup. */
export function stampNextColors(editor: Editor) {
  return editor.sideEffects.registerBeforeCreateHandler("shape", (shape, source) => {
    if (source !== "user" || shape.type === "frame" || shape.type === "horse") return shape;
    const colors = nextColors.get();
    return Object.keys(colors).length ? { ...shape, meta: { ...colors, ...shape.meta } } : shape;
  });
}
