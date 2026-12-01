import type { RoomDetail, RoomSummary } from "@board/shared/rooms";
import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { SiteHeader } from "../components/site-header";
import { Avatar, Button, FormError, Input } from "../components/ui";
import { api } from "../lib/api";

const when = (iso: string) =>
  new Intl.DateTimeFormat("th-TH-u-ca-gregory", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

/** /rooms: every room this user owns or was invited to, plus "new room". */
export function RoomsPage() {
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    api<RoomSummary[]>("/rooms").then(setRooms, (e: Error) => setError(e.message));
  }, []);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name"));
    try {
      const room = await api<RoomDetail>("/rooms", { body: { name } });
      navigate(`/rooms/${room.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-[1248px] px-6 py-10">
        <h1 className="font-display text-4xl font-bold uppercase text-heading">ห้องของฉัน</h1>
        <form onSubmit={create} className="mt-6 flex max-w-[560px] gap-2">
          <Input name="name" placeholder="ชื่อห้องใหม่ เช่น Japan Cup 2026" aria-label="ชื่อห้องใหม่" required maxLength={60} />
          <Button type="submit" className="shrink-0">สร้างห้อง</Button>
        </form>
        <div className="mt-3 max-w-[560px]">
          <FormError message={error} />
        </div>
        {rooms && rooms.length === 0 && <p className="mt-8 text-ink-muted">ยังไม่มีห้อง สร้างห้องใหม่ หรือขอลิงก์เชิญจากเจ้าของห้อง</p>}
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rooms?.map((r) => (
            <li key={r.id}>
              <Link to={`/rooms/${r.id}`} className="block border border-band-alt bg-band p-4 text-ink no-underline hover:border-royal hover:text-ink">
                <span className="block truncate font-display text-2xl font-bold uppercase text-heading">{r.name}</span>
                <span className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
                  <Avatar url={r.owner.avatarUrl} name={r.owner.displayName} size={20} />
                  {r.isOwner ? "ห้องของคุณ" : r.owner.displayName} · {r.memberCount} คน
                </span>
                <span className="mt-1 block text-xs text-ink-muted">อัปเดตล่าสุด {when(r.activityAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
