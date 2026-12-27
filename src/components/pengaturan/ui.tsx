import type { ReactNode } from "react";

export const inputCls =
  "w-full px-[10px] py-[9px] border-[1.5px] border-[var(--border)] rounded-[8px] text-[0.82rem] text-[var(--text)] bg-[var(--input-bg)] outline-none focus:border-[#0ea5a0] font-[inherit]";

export const gradasi = "linear-gradient(135deg, #0ea5a0, #0d7a8a, #2d6a7f)";

/** Kelas tombol pilihan (jenjang, hari aktif). */
export const pilihanCls = (aktif: boolean) =>
  `py-[10px] rounded-[10px] text-[0.78rem] font-bold border-[1.5px] cursor-pointer ${
    aktif ? "border-[#0ea5a0] bg-[rgba(14,165,160,0.1)] text-[#0ea5a0]" : "border-[var(--border)] bg-[var(--card-bg)] text-[var(--text-light)]"
  }`;

export function JudulBagian({ children }: { children: ReactNode }) {
  return <div className="text-[0.66rem] font-extrabold tracking-[0.08em] uppercase text-[var(--text-light)] mt-5 first:mt-1 mb-2 px-1">{children}</div>;
}

export function Kartu({ ikon, judul, warna = "#0ea5a0", children }: { ikon: ReactNode; judul: string; warna?: string; children: ReactNode }) {
  return (
    <div className="bg-[var(--card-bg)] rounded-xl border border-[var(--border)] p-[14px] mb-3" style={{ borderLeft: `4px solid ${warna}` }}>
      <div className="text-[0.8rem] font-bold flex items-center gap-[6px] mb-[10px]">{ikon} {judul}</div>
      {children}
    </div>
  );
}

export function Label({ teks, children }: { teks: string; children: ReactNode }) {
  return (
    <label className="block mb-3">
      <span className="block text-[0.65rem] font-bold text-[var(--text-light)] mb-1 uppercase">{teks}</span>
      {children}
    </label>
  );
}

export function Saklar({ label, aktif, onUbah, warna = "#0ea5a0" }: { label: string; aktif: boolean; onUbah: (aktif: boolean) => void; warna?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={aktif}
      aria-label={label}
      onClick={() => onUbah(!aktif)}
      className="relative w-11 h-6 rounded-full transition-colors cursor-pointer border-none flex-shrink-0"
      style={{ background: aktif ? warna : "var(--border)" }}
    >
      <span className={`absolute top-[2px] left-[2px] w-5 h-5 rounded-full bg-white transition-transform shadow ${aktif ? "translate-x-5" : ""}`} />
    </button>
  );
}
