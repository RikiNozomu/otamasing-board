import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { Tldraw } from "tldraw";
import "tldraw/tldraw.css";
import { CAMERA } from "../board/board";
import { followScreen } from "../board/screen";
import { boardShapeUtils } from "../board/shapes";
import { syncBoard } from "../board/sync";

const KICKED = "เจ้าของห้องปิดการนำเสนอ หรือเปลี่ยนลิงก์แล้ว";

/**
 * /p/:token: the presentation view, for a capture card or a second screen. No sign-in and no UI: the board inside
 * the presentation frame and everyone's cursors and lasers, which fade after the room's idle time.
 */
export function PresentPage() {
  const { token = "" } = useParams();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");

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
        shapeUtils={boardShapeUtils}
        cameraOptions={{ ...CAMERA, isLocked: true }}
        getShapeVisibility={(s) => (s.type === "screen" ? "hidden" : "inherit")}
        onMount={(editor) => {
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
            stopFollow();
            stopSync();
          };
        }}
      />
    </div>
  );
}
