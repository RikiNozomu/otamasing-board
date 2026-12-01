import { SiteHeader } from "../components/site-header";
import { useAuth } from "../lib/auth";

/** Placeholder until the room list lands (next PR). */
export function Home() {
  const { me } = useAuth();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-[1248px] px-6 py-10">
        <h1 className="font-display text-4xl font-bold uppercase text-heading">ห้องของฉัน</h1>
        <p className="mt-2 text-ink-muted">สวัสดี {me?.displayName} ระบบห้องจะตามมาใน PR ถัดไป</p>
      </main>
    </>
  );
}
