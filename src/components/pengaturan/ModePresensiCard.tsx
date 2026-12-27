import { useEffect, useState, type ReactNode } from "react";
import { Check, Lock, QrCode, UserCheck, Video } from "lucide-react";
import { useToast } from "@/components/shared/Toast";
import { useApp } from "@/contexts/AppContext";
import { canUse, QR_MODE_EVENT } from "@/lib/features";
import { Kartu, Saklar } from "./ui";

const nyala = (key: string) => localStorage.getItem(key) === "1";

function bacaMode() {
  if (localStorage.getItem("bgy_auto_hadir") === null) localStorage.setItem("bgy_auto_hadir", "1");
  return { qr: nyala("bgy_qr_mode"), qrPilih: nyala("bgy_qr_picker"), pjj: nyala("bgy_pjj_mode"), autoHadir: nyala("bgy_auto_hadir") };
}

/** Mode QR, Mode PJJ, dan isi hadir otomatis. Tersimpan di perangkat ini. */
export function ModePresensiCard({ onUpgrade }: { onUpgrade: (alasan: string) => void }) {
  const { tier } = useApp();
  const { toast } = useToast();
  const [mode, setMode] = useState(bacaMode);
  const bolehQr = canUse("qr_mode", tier);
  const bolehPjj = canUse("pjj_mode", tier);

  useEffect(() => {
    const segarkan = () => setMode(bacaMode());
    window.addEventListener(QR_MODE_EVENT, segarkan);
    return () => window.removeEventListener(QR_MODE_EVENT, segarkan);
  }, []);

  const simpan = (perubahan: Record<string, boolean>, pesan: string) => {
    for (const [key, aktif] of Object.entries(perubahan)) localStorage.setItem(key, aktif ? "1" : "0");
    setMode(bacaMode());
    window.dispatchEvent(new Event(QR_MODE_EVENT));
    window.dispatchEvent(new Event("storage"));
    toast(pesan);
  };

  // QR dan PJJ tidak bisa aktif bersamaan.
  const ubahQr = (aktif: boolean) => {
    if (aktif) localStorage.removeItem("bgy_qr_hint_seen");
    simpan(
      aktif ? { bgy_qr_mode: true, bgy_pjj_mode: false, bgy_auto_hadir: false } : { bgy_qr_mode: false },
      aktif ? "✅ Mode QR aktif. Auto Hadir dimatikan, bisa dinyalakan lagi" : "Mode QR: OFF"
    );
  };
  const ubahPjj = (aktif: boolean) => {
    if (aktif) localStorage.removeItem("bgy_pjj_hint_seen");
    simpan(aktif ? { bgy_pjj_mode: true, bgy_qr_mode: false } : { bgy_pjj_mode: false }, aktif ? "✅ Mode PJJ aktif. Kirim link ke siswa" : "Mode PJJ: OFF");
  };

  return (
    <Kartu ikon={<UserCheck size={15} />} judul="Mode Presensi" warna="#3b82f6">
      <Baris ikon={<QrCode size={14} className="text-[#0ea5a0]" />} judul="Mode QR" ket="Scan kartu QR siswa dari halaman Presensi">
        {bolehQr
          ? <Saklar label="Mode QR" aktif={mode.qr} onUbah={ubahQr} />
          : <Terkunci paket="PRO" onClick={() => onUpgrade("Mode QR hanya tersedia di paket PRO.")} />}
      </Baris>
      {bolehQr && mode.qr && (
        <div className="pl-6 border-l-2 border-[#0ea5a0]/30 ml-[6px]">
          <Baris judul="Pilih Status Saat Scan" ket="OFF: auto Hadir • ON: muncul Hadir/Sakit/Izin/Alpha/Terlambat">
            <Saklar label="Pilih Status Saat Scan" aktif={mode.qrPilih} onUbah={(v) => simpan({ bgy_qr_picker: v }, v ? "✅ Pilih Status: ON" : "Pilih Status: OFF (auto Hadir)")} />
          </Baris>
        </div>
      )}
      <div className="h-px bg-[var(--border)] my-1" />
      <Baris ikon={<Video size={14} className="text-[#8b5cf6]" />} judul="Mode PJJ" ket="Siswa absen sendiri lewat link (kelas online)">
        {bolehPjj
          ? <Saklar label="Mode PJJ" aktif={mode.pjj} onUbah={ubahPjj} warna="#8b5cf6" />
          : <Terkunci paket="PLUS" onClick={() => onUpgrade("Mode PJJ tersedia di paket PLUS dan PRO.")} />}
      </Baris>
      <div className="h-px bg-[var(--border)] my-1" />
      <Baris ikon={<Check size={14} className="text-[#16a34a]" />} judul="Isi Hadir Otomatis" ket={'Semua siswa auto "Hadir", edit yang tidak hadir'}>
        <Saklar label="Isi Hadir Otomatis" aktif={mode.autoHadir} onUbah={(v) => simpan({ bgy_auto_hadir: v }, v ? "✅ Isi Hadir Otomatis: ON" : "Isi Hadir Otomatis: OFF")} />
      </Baris>
      {bolehQr && mode.qr && <Catatan>Cetak kartu QR di menu Siswa, lalu scan dari tombol di halaman Presensi</Catatan>}
      {bolehPjj && mode.pjj && <Catatan>Aktifkan "Absen Mandiri" per kelas di menu Siswa, lalu bagikan link ke siswa</Catatan>}
    </Kartu>
  );
}

function Baris({ ikon, judul, ket, children }: { ikon?: ReactNode; judul: string; ket: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 py-[6px]">
      {ikon && <span className="self-start mt-[2px]">{ikon}</span>}
      <div className="flex-1 min-w-0">
        <div className="text-[0.78rem] font-semibold text-[var(--text)]">{judul}</div>
        <div className="text-[0.68rem] text-[var(--text-light)]">{ket}</div>
      </div>
      {children}
    </div>
  );
}

function Terkunci({ paket, onClick }: { paket: "PLUS" | "PRO"; onClick: () => void }) {
  const warna = paket === "PRO" ? "bg-[#f59e0b]/15 text-[#b45309] border-[#f59e0b]/30" : "bg-[#0ea5a0]/15 text-[#0ea5a0] border-[#0ea5a0]/30";
  return (
    <button onClick={onClick} className={`flex items-center gap-1 text-[0.62rem] px-[8px] py-[4px] rounded-full font-bold border cursor-pointer flex-shrink-0 ${warna}`}>
      <Lock size={11} /> {paket}
    </button>
  );
}

function Catatan({ children }: { children: ReactNode }) {
  return <div className="text-[0.65rem] text-[var(--text-light)] mt-2 pt-2 border-t border-[var(--border)]">💡 {children}</div>;
}
