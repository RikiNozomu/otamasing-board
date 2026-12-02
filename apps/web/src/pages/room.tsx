import type { RoomDetail } from "@board/shared/rooms";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { Board } from "../board/board";
import { SiteHeader } from "../components/site-header";
import { Avatar, Button, ColorPick } from "../components/ui";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { lastRoom } from "../lib/last-room";
import { RoomSettings } from "./room-settings";

/** /rooms/:id: one room. Remembers itself as this browser's latest room. */
export function RoomPage() {
  const { id = "" } = useParams();
  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const { me } = useAuth();
  const myColor = room?.members.find((m) => m.id === me?.id)?.color;
  const setMemberColor = (userId: string, color: string) => setRoom((r) => r && { ...r, members: r.members.map((m) => (m.id === userId ? { ...m, color } : m)) });

  useEffect(() => {
    setRoom(null);
    setError(null);
    api<RoomDetail>(`/rooms/${id}`).then(
      (r) => {
        setRoom(r);
        lastRoom.set(r.id);
      },
      (e: Error) => {
        if (lastRoom.get() === id) lastRoom.clear();
        setError(e.message);
      },
    );
  }, [id]);

  return (
    <div className="flex h-dvh flex-col">
      <SiteHeader />
      {error && (
        <main className="mx-auto w-full max-w-[1248px] px-6 py-10">
          <p role="alert">{error}</p>
          <Link to="/rooms">ไปหน้าห้องของฉัน</Link>
        </main>
      )}
      {room && (
        <>
          <div className="flex flex-wrap items-center gap-3 border-b border-band-alt bg-band px-4 py-2">
            <h1 className="min-w-0 truncate font-display text-2xl font-bold uppercase text-heading">{room.name}</h1>
            {!room.canEdit && <span className="bg-navy px-2 py-0.5 text-xs text-white">ดูอย่างเดียว</span>}
            <ul className="ml-auto flex -space-x-1" aria-label="สมาชิก">
              {room.members.slice(0, 8).map((m) => (
                <li key={m.id} title={m.displayName} style={{ boxShadow: `0 0 0 2px ${m.color}` }}>
                  <Avatar url={m.avatarUrl} name={m.displayName} size={28} />
                </li>
              ))}
            </ul>
            {room.members.length > 8 && <span className="text-sm text-ink-muted">+{room.members.length - 8}</span>}
            {me && myColor && (
              <ColorPick
                value={myColor}
                text="สีของฉัน"
                label="สีเคอร์เซอร์และเลเซอร์ของฉัน"
                onPick={(color) => void api<RoomDetail>(`/rooms/${room.id}/members/${me.id}/color`, { method: "PUT", body: { color } }).then(setRoom)}
              />
            )}
            {room.isOwner && (
              <Button variant="plain" className="h-9" onClick={() => setSettings(true)}>
                ตั้งค่าห้อง
              </Button>
            )}
          </div>
          {/* isolate: tldraw's own z-indexes stay below the settings panel */}
          <main className="relative isolate flex-1 bg-board-ground" data-testid="board">
            {me && (
              <Board
                key={room.id}
                roomId={room.id}
                me={me}
                onAccess={(canEdit) => setRoom((r) => r && { ...r, canEdit })}
                onColor={setMemberColor}
                onKicked={(reason) => {
                  lastRoom.clear();
                  setRoom(null);
                  setError(reason === "banned" ? "คุณถูกแบนจากห้องนี้" : reason === "suspended" ? "บัญชีนี้ถูกระงับ" : "ห้องนี้ถูกลบแล้ว");
                }}
              />
            )}
          </main>
          {settings && room.isOwner && <RoomSettings room={room} onChange={setRoom} onClose={() => setSettings(false)} />}
        </>
      )}
    </div>
  );
}
