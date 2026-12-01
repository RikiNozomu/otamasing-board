import type { Me } from "@board/shared/auth";
import { type FormEvent, type ReactNode, useState } from "react";
import { SiteHeader } from "../components/site-header";
import { Avatar, Button, Field, FormError, Input } from "../components/ui";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { squareWebp } from "../lib/avatar";

/** Profile: picture, display name and password. */
export function SettingsPage() {
  const { me, setMe } = useAuth();
  if (!me) return null;
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-[640px] space-y-8 px-6 py-10">
        <h1 className="font-display text-4xl font-bold uppercase text-heading">ตั้งค่าโปรไฟล์</h1>
        <p className="text-ink-muted">
          ชื่อผู้ใช้: <span className="font-medium text-ink">{me.username}</span>
        </p>
        <PictureSection me={me} setMe={setMe} />
        <NameSection me={me} setMe={setMe} />
        <PasswordSection />
      </main>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border border-band-alt bg-band p-6">
      <h2 className="mb-4 font-display text-2xl font-bold uppercase text-heading">{title}</h2>
      {children}
    </section>
  );
}

/** Runs a save, keeping its error and a short "saved" note. */
function useSave() {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await fn();
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  return { error, done, busy, run };
}

const Saved = ({ show }: { show: boolean }) => (show ? <span className="text-sm text-ink-muted" role="status">บันทึกแล้ว</span> : null);

function PictureSection({ me, setMe }: { me: Me; setMe: (me: Me) => void }) {
  const save = useSave();
  return (
    <Section title="รูปโปรไฟล์">
      <div className="flex flex-wrap items-center gap-4">
        <Avatar url={me.avatarUrl} name={me.displayName} size={96} />
        <div className="space-y-2">
          <label className="inline-flex h-10 cursor-pointer items-center border border-band-alt bg-background px-4 font-display text-lg font-semibold uppercase tracking-wide hover:bg-band-alt">
            เลือกรูป…
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void save.run(async () => setMe(await api<Me>("/me/avatar", { method: "PUT", body: await squareWebp(file) })));
              }}
            />
          </label>
          {me.avatarUrl && (
            <Button variant="plain" className="ml-2" disabled={save.busy} onClick={() => save.run(async () => setMe(await api<Me>("/me/avatar", { method: "DELETE" })))}>
              ลบรูป
            </Button>
          )}
          <p className="text-xs text-ink-muted">ระบบตัดตรงกลางเป็นสี่เหลี่ยมจัตุรัสให้เอง</p>
          <Saved show={save.done} />
        </div>
      </div>
      <div className="mt-3">
        <FormError message={save.error} />
      </div>
    </Section>
  );
}

function NameSection({ me, setMe }: { me: Me; setMe: (me: Me) => void }) {
  const save = useSave();
  return (
    <Section title="ชื่อที่แสดง">
      <form
        className="space-y-4"
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const displayName = String(new FormData(e.currentTarget).get("displayName"));
          void save.run(async () => setMe(await api<Me>("/me", { method: "PATCH", body: { displayName } })));
        }}
      >
        <Field label="ชื่อที่แสดง" hint="ชื่อที่คนอื่นเห็นบนกระดานและ cursor">
          <Input name="displayName" defaultValue={me.displayName} required maxLength={40} />
        </Field>
        <FormError message={save.error} />
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={save.busy}>บันทึก</Button>
          <Saved show={save.done} />
        </div>
      </form>
    </Section>
  );
}

function PasswordSection() {
  const save = useSave();
  return (
    <Section title="เปลี่ยนรหัสผ่าน">
      <form
        className="space-y-4"
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          void save.run(async () => {
            await api("/me/password", { method: "PUT", body: { current: data.get("current"), next: data.get("next") } });
            form.reset();
          });
        }}
      >
        <Field label="รหัสผ่านปัจจุบัน">
          <Input name="current" type="password" autoComplete="current-password" required />
        </Field>
        <Field label="รหัสผ่านใหม่" hint="อย่างน้อย 8 ตัว เครื่องอื่นที่เข้าสู่ระบบอยู่จะถูกออกจากระบบ">
          <Input name="next" type="password" autoComplete="new-password" required minLength={8} />
        </Field>
        <FormError message={save.error} />
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={save.busy}>เปลี่ยนรหัสผ่าน</Button>
          <Saved show={save.done} />
        </div>
      </form>
    </Section>
  );
}
