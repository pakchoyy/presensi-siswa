import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import type { Student } from "@/types/entities";
import { useApp } from "@/contexts/AppContext";
import { resolveLogo } from "@/lib/constants";
import type { KartuQrOptions } from "@/lib/qr-card";
import { AksiForm, Sheet } from "@/components/shared/Sheet";
import { LogoUpload } from "@/components/shared/LogoUpload";

const WARNA = [
  { nama: "Toska", hex: "#0ea5a0" },
  { nama: "Biru", hex: "#2563eb" },
  { nama: "Ungu", hex: "#7c3aed" },
  { nama: "Merah", hex: "#dc2626" },
  { nama: "Oranye", hex: "#ea580c" },
  { nama: "Hijau", hex: "#15803d" },
];
const KEY = "bgy_kartu_qr";

function bacaSetelan(): { warna: string; pakaiLogo: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (/^#[0-9a-f]{6}$/i.test(v?.warna)) return { warna: v.warna, pakaiLogo: v.pakaiLogo !== false };
  } catch { /* pakai bawaan */ }
  return { warna: WARNA[0].hex, pakaiLogo: true };
}

interface Props {
  siswa: Student[];
  namaKelas: string;
  sibuk: boolean;
  /** Absen Mandiri kelas ini sudah aktif. */
  absenMandiri: boolean;
  onCetak: (opsi: KartuQrOptions, nyalakanAbsenMandiri: boolean) => void;
  onClose: () => void;
}

/** Atur warna & logo kartu QR dengan pratinjau langsung, lalu buat PDF-nya. */
export function KartuQrSheet({ siswa, namaKelas, sibuk, absenMandiri, onCetak, onClose }: Props) {
  const { school } = useApp();
  const [setelan, setSetelan] = useState(bacaSetelan);
  const [gambar, setGambar] = useState("");
  const [nyalakan, setNyalakan] = useState(false);
  const { warna, pakaiLogo } = setelan;
  const contoh = siswa[0];
  const namaSekolah = school?.nama;
  const logoUrl = pakaiLogo ? resolveLogo(school?.logoUrl) : undefined;

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(setelan));
  }, [setelan]);

  useEffect(() => {
    let batal = false;
    import("@/lib/qr-card")
      // Token contoh: kerapatan QR di pratinjau sama dengan hasil cetak walau siswa belum punya token.
      .then((m) => m.pratinjauKartu({ ...contoh, absenToken: contoh.absenToken || "00000000-0000-4000-8000-000000000000" }, { namaKelas, namaSekolah, logoUrl, warna, baseUrl: window.location.origin }))
      .then((url) => { if (!batal) setGambar(url); })
      .catch(() => {});
    return () => { batal = true; };
  }, [contoh, namaKelas, namaSekolah, logoUrl, warna]);

  const judul = "text-[0.68rem] font-bold text-[var(--text-light)] mb-[6px] uppercase";
  const kustom = !WARNA.some((w) => w.hex === warna);
  return (
    <Sheet label="Kartu QR" onClose={sibuk ? undefined : onClose}>
      <div className="text-[0.85rem] font-bold mb-3 text-center">Desain Kartu QR</div>
      <div className="w-[190px] aspect-[60/72] mx-auto mb-4">
        {gambar && <img src={gambar} alt={`Contoh kartu ${contoh.nama}`} className="w-full h-full" />}
      </div>

      <div className={judul}>Warna</div>
      <div className="flex justify-between mb-4">
        {WARNA.map((w) => (
          <button
            key={w.hex}
            type="button"
            aria-label={w.nama}
            aria-pressed={warna === w.hex}
            onClick={() => setSetelan((s) => ({ ...s, warna: w.hex }))}
            className="w-10 h-10 rounded-full border-none text-white flex items-center justify-center cursor-pointer"
            style={{ background: w.hex }}
          >
            {warna === w.hex && <Check size={18} />}
          </button>
        ))}
        <label
          className="relative w-10 h-10 rounded-full flex items-center justify-center text-white cursor-pointer focus-within:outline focus-within:outline-2"
          style={{ background: kustom ? warna : "conic-gradient(#ef4444,#f59e0b,#22c55e,#06b6d4,#6366f1,#ec4899,#ef4444)" }}
        >
          {kustom && <Check size={18} style={{ filter: "drop-shadow(0 0 2px #000)" }} />}
          <input
            type="color"
            aria-label="Warna lain"
            value={warna}
            onChange={(e) => setSetelan((s) => ({ ...s, warna: e.target.value }))}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </label>
      </div>

      <label className="flex items-center justify-between mb-3 cursor-pointer">
        <span className="text-[0.8rem] font-bold">Logo di tengah QR</span>
        <input
          type="checkbox"
          checked={pakaiLogo}
          onChange={(e) => setSetelan((s) => ({ ...s, pakaiLogo: e.target.checked }))}
          className="w-5 h-5 accent-[#0ea5a0]"
        />
      </label>
      {pakaiLogo && (
        <div className="mb-4">
          <LogoUpload editable />
        </div>
      )}

      {!absenMandiri && (
        <label className="flex items-start justify-between gap-3 mb-4 cursor-pointer">
          <span>
            <span className="block text-[0.8rem] font-bold">Bisa discan kamera HP biasa</span>
            <span className="block text-[0.7rem] text-[var(--text-light)]">Menyalakan Absen Mandiri di kelas ini, jadi hadir tidak lagi terisi otomatis. Tidak perlu kalau scan lewat Mode QR di aplikasi.</span>
          </span>
          <input
            type="checkbox"
            checked={nyalakan}
            onChange={(e) => setNyalakan(e.target.checked)}
            className="w-5 h-5 flex-shrink-0 accent-[#0ea5a0]"
          />
        </label>
      )}

      <AksiForm
        onBatal={onClose}
        onSimpan={() => onCetak({ namaKelas, namaSekolah, logoUrl, warna, baseUrl: window.location.origin }, nyalakan)}
        teks={`Buat PDF (${siswa.length})`}
        teksSibuk="Membuat PDF..."
        sibuk={sibuk}
      />
    </Sheet>
  );
}
