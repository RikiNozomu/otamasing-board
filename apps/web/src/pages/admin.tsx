import { AUDIT_ACTIONS, AUDIT_DAYS, type AdminRoom, type AdminStatus, type AdminUser, type AuditEntry } from "@board/shared/admin";
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import { SiteHeader } from "../components/site-header";
import { Avatar, Button, FormError, Input } from "../components/ui";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

const when = (iso: string) => new Intl.DateTimeFormat("th-TH-u-ca-gregory", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

const TABS = { users: "ผู้ใช้", rooms: "ห้อง", system: "ระบบ", audit: "บันทึกการกระทำ" } as const;
type Tab = keyof typeof TABS;

/** /admin: users, every room, Redis and the flush round, and the audit log. Admins only (the api checks too). */
export function AdminPage() {
  const { me } = useAuth();
  const [tab, setTab] = useState<Tab>("users");
  if (me?.role !== "ADMIN")
    return (
      <>
        <SiteHeader />
        <main className="mx-auto max-w-[1248px] px-6 py-10">
          <FormError message="สำหรับผู้ดูแลระบบเท่านั้น" />
        </main>
      </>
    );
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-[1248px] px-6 py-10">
        <h1 className="font-display text-4xl font-bold uppercase text-heading">ผู้ดูแลระบบ</h1>
        <div role="tablist" className="mt-6 flex flex-wrap border-b border-band-alt">
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`-mb-px cursor-pointer border-b-4 px-4 py-2 font-display text-lg font-semibold uppercase ${tab === t ? "border-brand-yellow text-heading" : "border-transparent text-ink-muted hover:text-ink"}`}
            >
              {TABS[t]}
            </button>
          ))}
        </div>
        <div role="tabpanel" aria-label={TABS[tab]} className="mt-6">
          {tab === "users" && <Users myId={me.id} />}
          {tab === "rooms" && <Rooms />}
          {tab === "system" && <System />}
          {tab === "audit" && <Audit />}
        </div>
      </main>
    </>
  );
}

/** Loads a list, and reloads it after a change. */
function useList<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<T>(path).then(setData, (e: Error) => setError(e.message)), [path]);
  useEffect(() => void load(), [load]);
  async function act(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  return { data, error, act };
}

const Row = ({ children, label }: { children: ReactNode; label: string }) => (
  <li aria-label={label} className="flex flex-wrap items-center gap-x-4 gap-y-2 border border-band-alt bg-band p-4">
    {children}
  </li>
);
const Tag = ({ children }: { children: ReactNode }) => <span className="border border-navy px-1.5 text-xs font-semibold text-navy">{children}</span>;

function Users({ myId }: { myId: string }) {
  const { data, error, act } = useList<AdminUser[]>("/admin/users");
  const [resetting, setResetting] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  function reset(e: FormEvent<HTMLFormElement>, user: AdminUser) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password"));
    void act(async () => {
      await api(`/admin/users/${user.id}/password`, { body: { password } });
      setResetting(null);
      setDone(`ตั้งรหัสผ่านใหม่ให้ @${user.username} แล้ว`);
    });
  }

  return (
    <>
      <FormError message={error} />
      {done && <p role="status" className="mb-3 text-sm text-ink-muted">{done}</p>}
      <ul className="space-y-2">
        {data?.map((u) => (
          <Row key={u.id} label={u.username}>
            <Avatar url={u.avatarUrl} name={u.displayName} size={36} />
            <span className="min-w-[12rem] flex-1">
              <span className="block font-medium text-ink">
                {u.displayName} {u.role === "ADMIN" && <Tag>ADMIN</Tag>} {u.suspended && <Tag>ระงับอยู่</Tag>}
              </span>
              <span className="block text-sm text-ink-muted">
                @{u.username} · สมัคร {when(u.createdAt)} · เป็นเจ้าของ {u.rooms} ห้อง
              </span>
            </span>
            {resetting === u.id ? (
              <form onSubmit={(e) => reset(e, u)} className="flex w-full gap-2 sm:w-auto">
                <Input name="password" type="password" autoComplete="new-password" aria-label="รหัสผ่านใหม่" placeholder="รหัสผ่านใหม่ (8 ตัวขึ้นไป)" required minLength={8} autoFocus />
                <Button type="submit" className="shrink-0">บันทึก</Button>
                <Button type="button" variant="plain" className="shrink-0" onClick={() => setResetting(null)}>ยกเลิก</Button>
              </form>
            ) : (
              <span className="flex gap-2">
                <Button variant="plain" onClick={() => (setResetting(u.id), setDone(null))}>รีเซ็ตรหัสผ่าน</Button>
                {u.id !== myId && (
                  <Button variant="plain" onClick={() => act(() => api(`/admin/users/${u.id}/suspend`, { body: { suspended: !u.suspended } }))}>
                    {u.suspended ? "ยกเลิกการระงับ" : "ระงับบัญชี"}
                  </Button>
                )}
              </span>
            )}
          </Row>
        ))}
      </ul>
    </>
  );
}

function Rooms() {
  const { data, error, act } = useList<AdminRoom[]>("/admin/rooms");
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <>
      <FormError message={error} />
      {data?.length === 0 && <p className="text-ink-muted">ยังไม่มีห้อง</p>}
      <ul className="space-y-2">
        {data?.map((r) => (
          <Row key={r.id} label={r.name}>
            <span className="min-w-[12rem] flex-1">
              <span className="block truncate font-display text-xl font-bold uppercase text-heading">{r.name}</span>
              <span className="flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
                <Avatar url={r.owner.avatarUrl} name={r.owner.displayName} size={18} />
                {r.owner.displayName} · {r.memberCount} คน · ออนไลน์ {r.online} · อัปเดตล่าสุด {when(r.activityAt)}
              </span>
              <span className="block text-xs text-ink-muted">
                {r.unsaved ? "มีการแก้ไขรอ flush ลงฐานข้อมูล · " : ""}
                {r.flushedAt ? `บันทึกลงฐานข้อมูลล่าสุด ${when(r.flushedAt)}` : "ยังไม่เคยบันทึกกระดานลงฐานข้อมูล"}
              </span>
            </span>
            {confirm === r.id ? (
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-sm">ลบห้องและกระดานทั้งหมด? ย้อนกลับไม่ได้</span>
                <Button onClick={() => act(() => api(`/admin/rooms/${r.id}`, { method: "DELETE" }))}>ยืนยันลบ</Button>
                <Button variant="plain" onClick={() => setConfirm(null)}>ยกเลิก</Button>
              </span>
            ) : (
              <Button variant="plain" onClick={() => setConfirm(r.id)}>ลบห้อง…</Button>
            )}
          </Row>
        ))}
      </ul>
    </>
  );
}

function System() {
  const { data, error, act } = useList<AdminStatus>("/admin/status");
  const stat = (label: string, value: ReactNode) => (
    <div className="border border-band-alt bg-band p-4">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="mt-1 font-display text-2xl font-bold text-heading">{value}</dd>
    </div>
  );
  return (
    <>
      <FormError message={error} />
      {data && (
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {stat("Redis", data.redis ? "เชื่อมต่อได้" : "เชื่อมต่อไม่ได้")}
          {stat("กระดานที่อยู่ใน Redis", data.liveBoards)}
          {stat("ห้องที่รอ flush", data.unsaved)}
          {stat(`flush รอบล่าสุด (ทุก ${data.flushEveryMin} นาที)`, data.lastFlushAt ? when(data.lastFlushAt) : "ยังไม่มีรอบตั้งแต่เซิร์ฟเวอร์เริ่ม")}
        </dl>
      )}
      <Button variant="plain" className="mt-4" onClick={() => act(async () => {})}>รีเฟรช</Button>
    </>
  );
}

function Audit() {
  const { data, error } = useList<AuditEntry[]>("/admin/audit");
  return (
    <>
      <FormError message={error} />
      <p className="mb-3 text-sm text-ink-muted">การกระทำของผู้ดูแลและเจ้าของห้อง ล่าสุด 200 รายการ เก็บไว้ {AUDIT_DAYS} วัน</p>
      {data?.length === 0 && <p className="text-ink-muted">ยังไม่มีรายการ</p>}
      <ul className="divide-y divide-band-alt border border-band-alt bg-band">
        {data?.map((e) => (
          <li key={e.id} className="flex flex-wrap gap-x-3 px-4 py-2 text-sm">
            <time dateTime={e.at} className="text-ink-muted">{when(e.at)}</time>
            <span className="font-medium text-ink">@{e.actor}</span>
            <span className="text-ink">{AUDIT_ACTIONS[e.action] ?? e.action}</span>
            <span className="text-ink">{e.target}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
