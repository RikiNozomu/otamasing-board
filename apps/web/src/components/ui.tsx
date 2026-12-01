import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

/** Primary = the brand-yellow button; plain = an outlined one. Square corners, Display font. */
export function Button({ variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "plain" }) {
  const look =
    variant === "primary"
      ? "bg-brand-yellow text-black hover:brightness-95"
      : "border border-band-alt bg-background text-ink hover:bg-band";
  return (
    <button
      className={`inline-flex h-10 items-center justify-center px-4 font-display text-lg font-semibold uppercase tracking-wide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-royal disabled:opacity-50 ${look} ${className}`}
      {...props}
    />
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className="h-10 w-full border border-band-alt bg-background px-3 text-base text-ink outline-none focus:border-royal focus:ring-2 focus:ring-royal/30"
      {...props}
    />
  );
}

/** A label above its control, with an optional hint under it. */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-muted">{hint}</span>}
    </label>
  );
}

/** An error line under a form. role=alert so screen readers announce it. */
export function FormError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="border-l-4 border-royal bg-band px-3 py-2 text-sm text-ink">
      {message}
    </p>
  ) : null;
}

/** The square profile picture, or the name's first letter on navy when there is none. */
export function Avatar({ url, name, size = 28 }: { url: string | null; name: string; size?: number }) {
  return url ? (
    <img src={url} alt="" width={size} height={size} className="shrink-0 object-cover" style={{ width: size, height: size }} />
  ) : (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center bg-royal font-display font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.55 }}
    >
      {initial(name)}
    </span>
  );
}

/** The first letter shown on a picture-less avatar. Thai leading vowels (เ แ โ ใ ไ) are skipped, so "โค้ช" shows ค. */
export function initial(name: string): string {
  const rest = name.trim().replace(/^[\u0E40-\u0E44]/, "");
  const [first] = new Intl.Segmenter("th", { granularity: "grapheme" }).segment(rest);
  return (first?.segment ?? "?").toUpperCase();
}

/** An on/off switch (role="switch"): yellow when on, as in the broadcast docks. */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 py-2 text-left disabled:opacity-50"
    >
      <span className="text-sm text-ink">{label}</span>
      <span className={`relative h-6 w-11 shrink-0 border ${checked ? "border-navy bg-brand-yellow" : "border-band-alt bg-background"}`}>
        <span className={`absolute top-0.5 h-[18px] w-[18px] bg-navy transition-[left] ${checked ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}
