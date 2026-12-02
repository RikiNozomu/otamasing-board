import type { Person, RoomDetail } from "@board/shared/rooms";
import { type FormEvent, type ReactNode, useState } from "react";
import { useNavigate } from "react-router";
import { Avatar, Button, ColorPick, FormError, Input, Switch } from "../components/ui";
import { api } from "../lib/api";
import { lastRoom } from "../lib/last-room";

/** The owner's panel: name, who may edit, invites, members' colours, bans and deleting the room. */
export function RoomSettings({ room, onChange, onClose }: { room: RoomDetail; onChange: (r: RoomDetail) => void; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState<"invite" | "present" | null>(null);
  const navigate = useNavigate();
  const base = `/rooms/${room.id}`;

  async function call(path: string, method: string, body?: unknown) {
    setBusy(true);
    setError(null);
    try {
      onChange(await api<RoomDetail>(`${base}${path}`, { method, body }));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const inviteUrl = room.inviteToken ? `${location.origin}/join/${room.inviteToken}` : null;
  const presentUrl = room.presentToken ? `${location.origin}/p/${room.presentToken}` : null;

  return (
    <aside aria-label="ตั้งค่าห้อง" className="fixed inset-y-0 right-0 z-20 flex w-[360px] max-w-[calc(100vw-48px)] flex-col border-l border-band-alt bg-background shadow-xl">
      <div className="flex items-center justify-between bg-navy px-4 py-3 text-white">
        <h2 className="font-display text-xl font-bold uppercase">ตั้งค่าห้อง</h2>
        <button type="button" onClick={onClose} className="cursor-pointer px-2 text-2xl leading-none" aria-label="ปิด">
          ×
        </button>
      </div>
      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        <FormError message={error} />

        <Group title="ชื่อห้อง">
          <form
            className="flex gap-2"
            onSubmit={(e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              void call("", "PATCH", { name: new FormData(e.currentTarget).get("name") });
            }}
          >
            <Input name="name" defaultValue={room.name} aria-label="ชื่อห้อง" required maxLength={60} />
            <Button type="submit" variant="plain" disabled={busy}>บันทึก</Button>
          </form>
        </Group>

        <Group title="สิทธิ์">
          <Switch label="สมาชิกแก้กระดานได้ (ปิด = ดูอย่างเดียว)" checked={room.membersCanEdit} disabled={busy} onChange={(on) => void call("", "PATCH", { membersCanEdit: on })} />
        </Group>

        <Group title="เชิญ">
          <form
            className="flex gap-2"
            onSubmit={async (e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const form = e.currentTarget;
              if (await call("/members", "POST", { username: new FormData(form).get("username") })) form.reset();
            }}
          >
            <Input name="username" placeholder="ชื่อผู้ใช้" aria-label="ชื่อผู้ใช้ที่จะเชิญ" required />
            <Button type="submit" variant="plain" disabled={busy}>เชิญ</Button>
          </form>
          <div className="mt-3 space-y-2">
            {inviteUrl ? (
              <>
                <Input readOnly value={inviteUrl} aria-label="ลิงก์เชิญ" onFocus={(e) => e.currentTarget.select()} />
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="plain"
                    onClick={async () => {
                      await navigator.clipboard.writeText(inviteUrl);
                      setCopied("invite");
                    }}
                  >
                    {copied === "invite" ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}
                  </Button>
                  <Button variant="plain" disabled={busy} onClick={() => void call("/invite-link", "POST")}>สร้างใหม่</Button>
                  <Button variant="plain" disabled={busy} onClick={() => void call("/invite-link", "DELETE")}>ปิดลิงก์</Button>
                </div>
                <p className="text-xs text-ink-muted">ใครมีลิงก์นี้และ login แล้วจะเข้าห้องได้ กด "สร้างใหม่" เพื่อยกเลิกลิงก์เดิม</p>
              </>
            ) : (
              <Button variant="plain" disabled={busy} onClick={() => void call("/invite-link", "POST")}>สร้างลิงก์เชิญ</Button>
            )}
          </div>
        </Group>

        <Group title="โหมดนำเสนอ">
          <div className="space-y-3">
            <Switch
              label="เปิดลิงก์นำเสนอ (ดูได้โดยไม่ต้อง login)"
              checked={!!presentUrl}
              disabled={busy}
              onChange={(on) => void call("/present-link", on ? "POST" : "DELETE")}
            />
            {presentUrl && (
              <>
                <Input readOnly value={presentUrl} aria-label="ลิงก์นำเสนอ" onFocus={(e) => e.currentTarget.select()} />
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="plain"
                    onClick={async () => {
                      await navigator.clipboard.writeText(presentUrl);
                      setCopied("present");
                    }}
                  >
                    {copied === "present" ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}
                  </Button>
                  <Button variant="plain" disabled={busy} onClick={() => void call("/present-link", "POST")}>สร้างใหม่</Button>
                </div>
                <p className="text-xs text-ink-muted">หน้านำเสนอแสดงเฉพาะในกรอบนำเสนอ (ปุ่ม "จอ" บนกระดาน) พร้อมเคอร์เซอร์และเลเซอร์ของทุกคน</p>
              </>
            )}
            <label className="flex items-center justify-between gap-2 text-sm">
              เคอร์เซอร์หายไปหลังหยุดขยับ
              <select
                className="h-9 border border-band-alt bg-background px-2"
                value={room.cursorFadeSec}
                disabled={busy}
                onChange={(e) => void call("", "PATCH", { cursorFadeSec: Number(e.currentTarget.value) })}
              >
                {[3, 4, 5].map((s) => (
                  <option key={s} value={s}>{s} วินาที</option>
                ))}
              </select>
            </label>
            <Switch label="สมาชิกย้ายและปรับขนาดกรอบนำเสนอได้ (ปิด = เจ้าของห้องเท่านั้น)" checked={room.frameEveryone} disabled={busy} onChange={(on) => void call("", "PATCH", { frameEveryone: on })} />
          </div>
        </Group>

        <Group title={`สมาชิก (${room.members.length})`}>
          <ul className="divide-y divide-band-alt">
            {room.members.map((m) => (
              <PersonRow key={m.id} person={m}>
                <ColorPick value={m.color} label={`สีเคอร์เซอร์และเลเซอร์ของ ${m.displayName}`} disabled={busy} onPick={(color) => void call(`/members/${m.id}/color`, "PUT", { color })} />
                {m.id === room.owner.id ? (
                  <span className="text-xs text-ink-muted">เจ้าของห้อง</span>
                ) : (
                  <Button variant="plain" className="h-8 px-2 text-base" disabled={busy} onClick={() => void call(`/bans/${m.id}`, "POST")}>
                    แบน
                  </Button>
                )}
              </PersonRow>
            ))}
          </ul>
        </Group>

        {room.banned && room.banned.length > 0 && (
          <Group title={`ถูกแบน (${room.banned.length})`}>
            <ul className="divide-y divide-band-alt">
              {room.banned.map((m) => (
                <PersonRow key={m.id} person={m}>
                  <Button variant="plain" className="h-8 px-2 text-base" disabled={busy} onClick={() => void call(`/bans/${m.id}`, "DELETE")}>
                    ปลดแบน
                  </Button>
                </PersonRow>
              ))}
            </ul>
          </Group>
        )}

        <Group title="ลบห้อง">
          {confirmDelete ? (
            <div className="space-y-2">
              <p className="text-sm">ลบห้อง "{room.name}" และกระดานทั้งหมด? ย้อนกลับไม่ได้</p>
              <div className="flex gap-2">
                <Button
                  className="bg-navy text-white hover:brightness-110"
                  disabled={busy}
                  onClick={async () => {
                    await api(base, { method: "DELETE" });
                    lastRoom.clear();
                    navigate("/rooms", { replace: true });
                  }}
                >
                  ยืนยันลบ
                </Button>
                <Button variant="plain" onClick={() => setConfirmDelete(false)}>ยกเลิก</Button>
              </div>
            </div>
          ) : (
            <Button variant="plain" onClick={() => setConfirmDelete(true)}>ลบห้องนี้…</Button>
          )}
        </Group>
      </div>
    </aside>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 font-display text-lg font-bold uppercase text-heading">{title}</h3>
      {children}
    </section>
  );
}

function PersonRow({ person, children }: { person: Person; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2 py-2">
      <Avatar url={person.avatarUrl} name={person.displayName} size={28} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{person.displayName}</span>
        <span className="block truncate text-xs text-ink-muted">@{person.username}</span>
      </span>
      {children}
    </li>
  );
}
