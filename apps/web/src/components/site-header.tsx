import { Link } from "react-router";
import { useAuth } from "../lib/auth";
import { Avatar } from "./ui";

/** The shared สนทนาม้าซิ่ง top bar (design-system SiteHeader): wordmark left, account right. */
export function SiteHeader() {
  const { me, logout } = useAuth();
  const link = "whitespace-nowrap text-white no-underline hover:text-white hover:underline";

  return (
    <header className="bg-navy px-6 py-4 text-white">
      <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-4 gap-y-2">
        <Link to="/" className={`font-display text-[20px] font-bold uppercase tracking-[0.025em] md:text-2xl ${link} hover:no-underline`}>
          สนทนาม้าซิ่ง Board
        </Link>
        {me && (
          <div className="ml-auto flex items-center gap-3 text-sm sm:gap-4">
            {me.role === "ADMIN" && (
              <Link to="/admin" className={link}>
                ผู้ดูแล
              </Link>
            )}
            <Link to="/rooms" className={link}>
              ห้องของฉัน
            </Link>
            <Link to="/settings" className={`flex items-center gap-2 ${link}`} aria-label="ตั้งค่าโปรไฟล์">
              <Avatar url={me.avatarUrl} name={me.displayName} />
              <span className="hidden max-w-[16ch] truncate sm:inline">{me.displayName}</span>
            </Link>
            <button
              type="button"
              className={`cursor-pointer ${link}`}
              onClick={async () => {
                await logout();
                // A full load, so no page guarded by RequireAuth redirects first with ?next=.
                window.location.assign("/login");
              }}
            >
              ออกจากระบบ
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
