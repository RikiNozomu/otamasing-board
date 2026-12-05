import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { type Editor, type TLShape, Tldraw, useValue } from "tldraw";
import "tldraw/tldraw.css";
import { CAMERA } from "../board/board";
import { $watching, HorseLabels } from "../board/horse";
import { followScreen, liveScreen } from "../board/screen";
import { boardShapeUtils } from "../board/shapes";
import { syncBoard } from "../board/sync";
import { Backdrop } from "../components/backdrop";

const KICKED = "เจ้าของห้องเปลี่ยนลิงก์นำเสนอแล้ว";
// Module constants: new ones each render would make tldraw build a new editor (and loop on setEditor).
const PRESENT_CAMERA = { ...CAMERA, isLocked: true };
const PRESENT_COMPONENTS = { OnTheCanvas: HorseLabels };
const hideScreens = (s: TLShape) => (s.type === "screen" ? "hidden" : "inherit");

/**
 * /p/:token: the presentation view, for a capture card or a second screen. No sign-in and no UI: the board inside
 * the screen on air and everyone's cursors and lasers, which fade after the room's idle time. With no screen on air,
 * or the screen paused, the backdrop instead.
 */
export function PresentPage() {
  const { token = "" } = useParams();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const on = useValue("on air", () => !!editor && !!liveScreen(editor)?.on, [editor]);

  useEffect(() => {
    document.title = name ? `${name} · นำเสนอ` : "นำเสนอ";
  }, [name]);

  if (error)
    return (
      <p role="alert" className="grid h-dvh place-items-center bg-navy p-6 text-center text-white">
        {error}
      </p>
    );

  return (
    <div className="fixed inset-0 bg-board-ground" data-testid="present">
      <Tldraw
        licenseKey={import.meta.env.VITE_TLDRAW_LICENSE_KEY}
        hideUi
        components={PRESENT_COMPONENTS}
        shapeUtils={boardShapeUtils}
        cameraOptions={PRESENT_CAMERA}
        getShapeVisibility={hideScreens}
        onMount={(editor) => {
          setEditor(editor);
          $watching.set(true);
          const stopFollow = followScreen(editor);
          const stopSync = syncBoard(editor, { watch: token }, null, {
            onStatus: () => {},
            onError: setError,
            onKicked: () => setError(KICKED),
            onPresent: (m) => {
              if (m.name) setName(m.name);
              // tldraw hides a collaborator's cursor once they have been still this long.
              (editor.options as { collaboratorInactiveTimeoutMs: number }).collaboratorInactiveTimeoutMs = m.cursorFadeSec * 1000;
            },
          });
          return () => {
            $watching.set(false);
            stopFollow();
            stopSync();
          };
        }}
      />
      {!on && <Backdrop />}
    </div>
  );
}
