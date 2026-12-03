import type { TLAssetStore } from "tldraw";

/** Longest side a pasted or dropped picture is kept at. */
const MAX_SIDE = 2048;
/**
 * A picture travels inside its asset record, in one socket.io message, so it must stay well under the server's
 * 5 MB message limit (a bigger one dropped the connection and left the shape without its picture: a grey box).
 * shortcut: pictures live inline in the board; move them to object storage if boards grow past a few dozen.
 */
export const MAX_DATA_URL = 3_000_000;

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** A still picture shrunk to MAX_SIDE as WebP; animated GIFs, SVGs and videos are kept as they are. */
async function shrink(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const webp = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
  return webp && webp.size < file.size ? webp : file;
}

/** Pictures go into the board as small data URLs; one too big even after shrinking is refused (tldraw shows a toast). */
export const boardAssets: TLAssetStore = {
  async upload(_asset, file) {
    const src = await toDataUrl(await shrink(file));
    if (src.length > MAX_DATA_URL) throw new Error("ไฟล์ใหญ่เกินไป");
    return { src };
  },
};
