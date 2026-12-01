import { Link } from "react-router";

/** The shared โอตะม้าซิ่ง top bar (design-system SiteHeader). Nav and account zone arrive with sign-in. */
export function SiteHeader() {
  return (
    <header className="bg-navy px-6 py-4 text-white">
      <div className="mx-auto max-w-[1200px]">
      <Link
        to="/"
        className="font-display text-[20px] font-bold uppercase tracking-[0.025em] text-white no-underline hover:text-white md:text-2xl"
      >
        โอตะม้าซิ่ง Board
      </Link>
      </div>
    </header>
  );
}
