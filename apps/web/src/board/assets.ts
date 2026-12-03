import { ASSET_MAX_BYTES, ASSET_TYPES } from "@board/shared/board";
import type { TLAssetStore } from "tldraw";

/** Longest side a pasted or dropped picture is kept at. */
const MAX_SIDE = 2048;
/**
 * A picture kept inside the board (no file storage set up, or a type R2 doesn't take) travels in its asset record,
 * in one socket.io message, so it must stay well under the server's 5 MB message limit: a bigger one dropped the
 * connection and left the shape without its picture (a grey box).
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

/** Inside the board, when it is small enough; otherwise refused (tldraw shows a toast). */
async function inline(blob: Blob) {
  const src = await toDataUrl(blob);
  if (src.length > MAX_DATA_URL) throw new Error("ไฟล์ใหญ่เกินไป");
  return { src };
}

/** A room's pictures: shrunk, then stored as files in R2 with the board keeping their links. */
export function boardAssets(roomId: string): TLAssetStore {
  return {
    async upload(_asset, file) {
      const blob = await shrink(file);
      if (!(blob.type in ASSET_TYPES) || blob.size > ASSET_MAX_BYTES) return inline(blob);
      const res = await fetch(`/api/rooms/${roomId}/assets`, { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
      if (res.status === 503) return inline(blob); // no file storage set up (local runs)
      if (!res.ok) throw new Error(`อัปโหลดรูปไม่ได้ (${res.status})`);
      return (await res.json()) as { src: string };
    },
  };
}
