import type { Me } from "@board/shared/auth";
import type { KickReason } from "@board/shared/board";
import { defaultColor } from "@board/shared/rooms";
import { useMemo, useState } from "react";
import { atom, createUserId, type Editor, react, Tldraw, type TLUiOverrides, type TLUserPreferences, UserRecordType, unsafe__withoutCapture } from "tldraw";
import "tldraw/tldraw.css";
import { boardAssets } from "./assets";
import { rotateByDrag } from "./course";
import { guardScreen, ScreenTool, TvIcon } from "./screen";
import { boardShapeUtils, stampNextColors } from "./shapes";
import { type BoardStatus, syncBoard } from "./sync";
import { boardComponents } from "./toolbar";

/** Our own laser in our colour, as everyone else sees it (tldraw draws its own laser red). */
function paintLaser(editor: Editor, color: string) {
  const t = unsafe__withoutCapture(() => editor.getCurrentTheme()); // don't re-run on the theme this changes
  editor.updateTheme({ ...t, colors: { ...t.colors, light: { ...t.colors.light, laser: color }, dark: { ...t.colors.dark, laser: color } } });
}

const BOARD_TOOLS = [ScreenTool];
/** The screen tool's button: drag out a 16:9 presentation screen. */
const OVERRIDES: TLUiOverrides = {
  tools(editor, tools) {
    tools.screen = { id: "screen", label: "จอนำเสนอ (ลากเป็น 16:9)", icon: <TvIcon />, onSelect: () => editor.setCurrentTool("screen") };
    return tools;
  },
};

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
  /** A member's cursor and laser colour, when the server sets it. */
  onColor?: (userId: string, color: string) => void;
};

/** The room's live tldraw board. */
export function Board({ roomId, me, onAccess, onKicked, onColor }: Props) {
  const [status, setStatus] = useState<BoardStatus>("connecting");
  const [error, setError] = useState<string | null>(null);

  const assets = useMemo(() => boardAssets(roomId), [roomId]);
  const { user, users, $user, setColor } = useMemo(() => {
    const color = defaultColor(me.id);
    const $user = atom("board user", UserRecordType.create({ id: createUserId(me.id), name: me.displayName, color, imageUrl: me.avatarUrl ?? "" }));
    const prefs = atom<TLUserPreferences>("board user preferences", { id: me.id, name: me.displayName, color, locale: "th" });
    const setColor = (c: string) => {
      $user.update((u) => ({ ...u, color: c }));
      prefs.update((p) => ({ ...p, color: c }));
    };
    return { $user, setColor, users: { currentUser: $user }, user: { userPreferences: prefs, setUserPreferences: (p: TLUserPreferences) => prefs.set(p) } };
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
        tools={BOARD_TOOLS}
        assets={assets}
        overrides={OVERRIDES}
        cameraOptions={CAMERA}
        onMount={(editor) => {
          const stopStamp = stampNextColors(editor);
          const stopRotate = rotateByDrag(editor);
          const stopGuard = guardScreen(editor);
          const stopLaser = react("laser colour", () => paintLaser(editor, $user.get().color));
          const stopSync = syncBoard(editor, { roomId }, $user, { onStatus: setStatus, onAccess, onKicked, onError: setError, onColor: (userId = me.id, c) => {
              if (userId === me.id) setColor(c);
              onColor?.(userId, c);
            } });
          return () => {
            stopLaser();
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
