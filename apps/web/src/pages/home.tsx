import { useEffect, useState } from "react";
import type { Health } from "@board/shared/api";
import { SiteHeader } from "../components/site-header";

/** Placeholder until sign-in and the room list land: shows that the api, Postgres and Redis answer. */
export function Home() {
  const [health, setHealth] = useState<"checking" | "ok" | "down">("checking");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? (r.json() as Promise<Health>) : Promise.reject()))
      .then(() => setHealth("ok"))
      .catch(() => setHealth("down"));
  }, []);

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-[1248px] px-6 py-10">
        <h1 className="font-display text-4xl font-bold uppercase text-heading">กระดานวางแผนการแข่ง</h1>
        <p className="mt-2 text-ink-muted">กำลังสร้าง ระบบบัญชีและห้องจะตามมาใน PR ถัดไป</p>
        <p className="mt-6" data-testid="health">
          สถานะระบบ: {health === "checking" ? "กำลังตรวจ…" : health === "ok" ? "พร้อมใช้งาน" : "ต่อเซิร์ฟเวอร์ไม่ได้"}
        </p>
      </main>
    </>
  );
}
