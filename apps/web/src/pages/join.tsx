import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { SiteHeader } from "../components/site-header";
import { api } from "../lib/api";

/** /join/:token: an invite link. Joins the room and opens it. */
export function JoinPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ roomId: string }>(`/invites/${token}`, { method: "POST" }).then(
      ({ roomId }) => navigate(`/rooms/${roomId}`, { replace: true }),
      (e: Error) => setError(e.message),
    );
  }, [token, navigate]);
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-[1248px] px-6 py-10">
        <p role={error ? "alert" : "status"}>{error ?? "กำลังเข้าห้อง…"}</p>
        {error && <Link to="/rooms">กลับไปหน้าห้องของฉัน</Link>}
      </main>
    </>
  );
}
