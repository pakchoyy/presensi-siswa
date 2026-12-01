import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

// Popup promosi sementara "Buat Soal" (Bantu Guru Yuk). Ubah atau matikan di sini saja.
export const PROMO_SOAL = {
  aktif: true,
  // Zona Asia/Jakarta (WIB, UTC+7). Selesai = batas akhir eksklusif (5 Des 23.59.59 masih tampil).
  mulai: "2026-12-01T00:00:00+07:00",
  selesai: "2026-12-06T00:00:00+07:00",
  maksPerHari: 2,
  jedaMenit: 180,
  tundaMs: 4000,
  link: "https://www.bantuguruyuk.web.id/soal/?utm_source=presensi-siswa&utm_medium=popup&utm_campaign=promo-soal-des26",
  varian: [
    {
      judul: "Soal ujian akhir semester belum jadi?",
      isi: "Buat Soal menyusun soal, kunci jawaban, dan kisi-kisi sekaligus. Tinggal unduh PDF atau Word.",
      tombol: "Coba gratis",
      tambahLink: "",
    },
    {
      judul: "Bikin soal gak sampai 10 menit",
      isi: "Pilih materi, atur jumlah PG, isian, dan uraian. Kunci dan kisi-kisi ikut jadi.",
      tombol: "Buat soal sekarang",
      tambahLink: "",
    },
    {
      judul: "Paket PRO Buat Soal Rp27.000",
      isi: "Aktif 6 bulan, 50 kali generate. Versi gratis tetap bisa dipakai 1 kali sehari.",
      tombol: "Lihat paket",
      tambahLink: "&v=pro",
    },
  ],
};

const KEY = "bgy_promo_soal";
type Catatan = { hari: string; jumlah: number; terakhir: number; klik: boolean; varian: number };

/** Tanggal kalender WIB (YYYY-MM-DD) untuk sebuah waktu. */
export function hariWib(ms: number): string {
  return new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
}

/** Aturan tampil murni, tanpa efek samping. */
export function bolehTampil(now: number, c: Catatan | null, cfg = PROMO_SOAL): boolean {
  if (!cfg.aktif) return false;
  if (now < Date.parse(cfg.mulai) || now >= Date.parse(cfg.selesai)) return false;
  if (!c || c.hari !== hariWib(now)) return true;
  if (c.klik || c.jumlah >= cfg.maksPerHari) return false;
  return now - c.terakhir >= cfg.jedaMenit * 60_000;
}

function baca(): Catatan | null {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; }
}
function tulis(c: Catatan): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(c)); return true; } catch { return false; }
}

let tampilSesiIni = false; // cadangan bila localStorage tidak bisa dipakai: cukup 1x per sesi

/** Ada form/modal lain terbuka, atau pengguna sedang mengetik? */
function sedangSibuk(self: HTMLElement | null): boolean {
  const a = document.activeElement as HTMLElement | null;
  if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return true;
  return Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], .fixed.inset-0')).some(
    (el) => el !== self && !self?.contains(el) && el.offsetParent !== null
  );
}

export function PromoSoal() {
  const [varian, setVarian] = useState<number | null>(null);
  const [masuk, setMasuk] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!bolehTampil(Date.now(), baca()) || tampilSesiIni) return;
    let timer = 0;
    const coba = () => {
      const now = Date.now();
      const c = baca();
      if (!bolehTampil(now, c) || tampilSesiIni) return;
      if (sedangSibuk(ref.current)) { timer = window.setTimeout(coba, 5000); return; }
      const n = PROMO_SOAL.varian.length;
      let v = Math.floor(Math.random() * n);
      if (c && v === c.varian) v = (v + 1 + Math.floor(Math.random() * (n - 1))) % n;
      const hari = hariWib(now);
      const lama = c && c.hari === hari ? c : null;
      const ok = tulis({ hari, jumlah: (lama?.jumlah || 0) + 1, terakhir: now, klik: false, varian: v });
      if (!ok) tampilSesiIni = true;
      setVarian(v);
      requestAnimationFrame(() => setMasuk(true));
    };
    const mulai = () => { timer = window.setTimeout(coba, PROMO_SOAL.tundaMs); };
    if (document.readyState === "complete") mulai();
    else window.addEventListener("load", mulai, { once: true });
    return () => { clearTimeout(timer); window.removeEventListener("load", mulai); };
  }, []);

  useEffect(() => {
    if (varian === null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setVarian(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [varian]);

  if (varian === null) return null;
  const v = PROMO_SOAL.varian[varian];

  const klik = () => {
    const c = baca();
    if (c) tulis({ ...c, klik: true });
    setVarian(null);
  };

  return (
    <div
      ref={ref}
      role="complementary"
      aria-label="Promosi Buat Soal"
      className={`fixed z-[250] left-3 right-3 bottom-[calc(84px+var(--ticker-h,0px))] lg:left-auto lg:right-4 lg:bottom-4 lg:w-[360px] rounded-2xl border border-[var(--border)] bg-[var(--card-bg)] text-[var(--text)] shadow-xl p-4 pr-12 transition-all duration-300 motion-reduce:transition-none ${masuk ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3 motion-reduce:translate-y-0"}`}
    >
      <button
        onClick={() => setVarian(null)}
        aria-label="Tutup promosi"
        className="absolute top-2 right-2 w-10 h-10 flex items-center justify-center rounded-full bg-transparent border-none text-[var(--text-light)] cursor-pointer"
      >
        <X size={18} />
      </button>
      <div className="text-[0.95rem] font-extrabold leading-snug mb-1">{v.judul}</div>
      <p className="text-[0.82rem] text-[var(--text-light)] leading-relaxed m-0 mb-3">{v.isi}</p>
      <a
        href={PROMO_SOAL.link + v.tambahLink}
        target="_blank"
        rel="noopener"
        onClick={klik}
        className="inline-flex items-center justify-center min-h-[40px] px-4 rounded-xl text-white font-bold text-[0.85rem] no-underline"
        style={{ background: "linear-gradient(135deg, #0ea5a0, #0d7a8a)" }}
      >
        {v.tombol}
      </a>
    </div>
  );
}
