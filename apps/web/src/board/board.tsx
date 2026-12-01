import type { Me } from "@board/shared/auth";
import type { KickReason } from "@board/shared/board";
import { useMemo, useState } from "react";
import { atom, createUserId, Tldraw, type TLUserPreferences, UserRecordType } from "tldraw";
import "tldraw/tldraw.css";
import { rotateByDrag } from "./course";
import { guardScreen } from "./screen";
import { boardShapeUtils, stampNextColors } from "./shapes";
import { type BoardStatus, syncBoard } from "./sync";
import { boardComponents } from "./toolbar";

/** Cursor colours, picked by user id so a person keeps theirs. No reds: red is the G1 badge's. */
const CURSOR_COLORS = ["#FF802B", "#F0A30A", "#9D5BD2", "#7B66DC", "#4465E9", "#02B1CC", "#11B3A3", "#39B178", "#E34BA9"];
export function cursorColor(userId: string) {
  let h = 0;
  for (const c of userId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return CURSOR_COLORS[h % CURSOR_COLORS.length]!;
}

/** Zoom far enough out to see a whole course, which is drawn large (8 px/m). */
export const CAMERA = { zoomSteps: [0.02, 0.05, 0.1, 0.25, 0.5, 1, 2, 4, 8] };

const STATUS_TEXT: Record<Exclude<BoardStatus, "online">, string> = {
  connecting: "กำลังเชื่อมต่อกระดาน…",
  offline: "หลุดการเชื่อมต่อ กำลังต่อใหม่… (แก้ไขไม่ได้ชั่วคราว)",
};

type Props = {
  roomId: string;
  me: Me;
  onAccess: (canEdit: boolean) => void;
  onKicked: (reason: KickReason) => void;
};

/** The room's live tldraw board. */
export function Board({ roomId, me, onAccess, onKicked }: Props) {
  const [status, setStatus] = useState<BoardStatus>("connecting");
  const [error, setError] = useState<string | null>(null);

  const { user, users, $user } = useMemo(() => {
    const color = cursorColor(me.id);
    const $user = atom("board user", UserRecordType.create({ id: createUserId(me.id), name: me.displayName, color, imageUrl: me.avatarUrl ?? "" }));
    const prefs = atom<TLUserPreferences>("board user preferences", { id: me.id, name: me.displayName, color, locale: "th" });
    return { $user, users: { currentUser: $user }, user: { userPreferences: prefs, setUserPreferences: (p: TLUserPreferences) => prefs.set(p) } };
  }, [me.id, me.displayName, me.avatarUrl]);

  if (error) return <p role="alert" className="p-6 text-on-navy">{error}</p>;

  return (
    <div className="absolute inset-0">
      <Tldraw
        licenseKey={import.meta.env.VITE_TLDRAW_LICENSE_KEY}
        user={user}
        users={users}
        shapeUtils={boardShapeUtils}
        components={boardComponents}
        cameraOptions={CAMERA}
        onMount={(editor) => {
          const stopStamp = stampNextColors(editor);
          const stopRotate = rotateByDrag(editor);
          const stopGuard = guardScreen(editor);
          const stopSync = syncBoard(editor, { roomId }, $user, { onStatus: setStatus, onAccess, onKicked, onError: setError });
          return () => {
            stopGuard();
            stopStamp();
            stopRotate();
            stopSync();
          };
        }}
      />
      {status !== "online" && (
        <div role="status" className="pointer-events-none absolute inset-x-0 top-14 z-[400] flex justify-center">
          <span className="bg-navy px-3 py-1 text-sm text-white shadow">{STATUS_TEXT[status]}</span>
        </div>
      )}
    </div>
  );
}
