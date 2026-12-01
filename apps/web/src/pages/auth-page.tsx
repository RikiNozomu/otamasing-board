import type { Me } from "@board/shared/auth";
import { type FormEvent, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { SiteHeader } from "../components/site-header";
import { Button, Field, FormError, Input } from "../components/ui";
import { api } from "../lib/api";
import { safeNext, useAuth } from "../lib/auth";

/** /login and /register: one card, two modes. Signed-in visitors go straight on. */
export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const { me, loading, setMe } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const next = safeNext(params.get("next"));
  const isLogin = mode === "login";

  if (loading) return null;
  if (me) return <Navigate to={next} replace />;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError(null);
    try {
      setMe(await api<Me>(isLogin ? "/auth/login" : "/auth/register", { body: form }));
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const other = `${isLogin ? "/register" : "/login"}${params.get("next") ? `?next=${encodeURIComponent(next)}` : ""}`;
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-[440px] px-6 py-12">
        <h1 className="font-display text-4xl font-bold uppercase text-heading">{isLogin ? "เข้าสู่ระบบ" : "สมัครสมาชิก"}</h1>
        <form onSubmit={submit} className="mt-6 space-y-4 border border-band-alt bg-band p-6">
          <Field label="ชื่อผู้ใช้" hint={isLogin ? undefined : "a-z, 0-9 หรือ _ ยาว 3–20 ตัว เปลี่ยนภายหลังไม่ได้"}>
            <Input name="username" autoComplete="username" required autoFocus />
          </Field>
          {!isLogin && (
            <Field label="ชื่อที่แสดง" hint="ชื่อที่คนอื่นเห็นบนกระดาน เปลี่ยนได้ทีหลัง">
              <Input name="displayName" autoComplete="nickname" required maxLength={40} />
            </Field>
          )}
          <Field label="รหัสผ่าน" hint={isLogin ? undefined : "อย่างน้อย 8 ตัว"}>
            <Input name="password" type="password" autoComplete={isLogin ? "current-password" : "new-password"} required />
          </Field>
          <FormError message={error} />
          <Button type="submit" disabled={busy} className="w-full">
            {isLogin ? "เข้าสู่ระบบ" : "สมัครและเข้าใช้งาน"}
          </Button>
        </form>
        <p className="mt-4 text-sm text-ink-muted">
          {isLogin ? "ยังไม่มีบัญชี? " : "มีบัญชีแล้ว? "}
          <Link to={other}>{isLogin ? "สมัครสมาชิก" : "เข้าสู่ระบบ"}</Link>
        </p>
      </main>
    </>
  );
}
