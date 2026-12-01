import type { RoomSummary } from "@board/shared/rooms";
import { useEffect } from "react";
import { useNavigate } from "react-router";
import { api } from "../lib/api";
import { lastRoom } from "../lib/last-room";

/** "/": open the room this browser last worked in, else the room with the latest activity, else the room list. */
export function StartPage() {
  const navigate = useNavigate();
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const rooms = await api<RoomSummary[]>("/rooms").catch(() => []);
      const remembered = lastRoom.get();
      const target = rooms.find((r) => r.id === remembered) ?? rooms[0];
      if (!cancelled) navigate(target ? `/rooms/${target.id}` : "/rooms", { replace: true });
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);
  return null;
}
