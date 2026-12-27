import { useEffect, useState } from "react";
import { AlertTriangle, ArrowUpCircle, CalendarCheck, Clock, Crown, Download, Key, Upload } from "lucide-react";
import { OtpVerify } from "@/components/auth/OtpVerify";
import { KodeTeman } from "@/components/pro/AffiliatePage";
import { useToast } from "@/components/shared/Toast";
import { useApp } from "@/contexts/AppContext";
import { useCloudAuth } from "@/contexts/CloudAuthContext";
import { PLUS_PRICE, PRO_PRICE } from "@/lib/constants";
import { cloudHapusDalamHari, LIMITS, tierLabel, trialDaysRemaining } from "@/lib/features";
import { generateId } from "@/lib/utils";
import { licenseRepo } from "@/repositories/dexie/license.repo";
import { teacherRepo } from "@/repositories/dexie/teacher.repo";
import { connectDevice, type ConnectInfo } from "@/services/device-connect.service";
import { licenseService } from "@/services/license.service";
import { syncService } from "@/services/sync.service";
import type { License } from "@/types/entities";
import { PageName, Tier } from "@/types/enums";
import { gradasi, inputCls, Kartu } from "./ui";

type InfoLisensi = Awaited<ReturnType<typeof licenseService.getStatus>>;

/** Status paket, aktivasi/perpanjangan kode, dan sambungan ke akun cloud. */
export function PaketCard() {
  const { tier, realTier, teacher, setActivePage } = useApp();
  const { isCloudConnected } = useCloudAuth();
  const berbayar = realTier !== Tier.FREE;
  const sisaTrial = berbayar ? 0 : trialDaysRemaining();
  const [info, setInfo] = useLisensi();

  return (
    <Kartu ikon={<Crown size={15} className={tier === Tier.PRO ? "text-[#f59e0b]" : "text-[#0ea5a0]"} />} judul="Paket & Lisensi">
      {berbayar ? (
        info ? <StatusLisensi info={info} /> : <div className="text-[0.74rem] text-[var(--text-light)] mb-3">Memuat info lisensi...</div>
      ) : (
        <div className="mb-3 text-[0.74rem] text-[var(--text)]">
          {sisaTrial > 0
            ? <>Kamu sedang <b>coba PRO gratis</b>, tersisa <b>{sisaTrial} hari</b>. Setelah itu otomatis jadi FREE ({LIMITS[Tier.FREE].kelas} kelas, {LIMITS[Tier.FREE].siswaPerKelas} siswa), data tetap aman.</>
            : <>Kamu memakai <b>FREE</b> ({LIMITS[Tier.FREE].kelas} kelas, {LIMITS[Tier.FREE].siswaPerKelas} siswa). Pilih PLUS atau PRO untuk kelas &amp; siswa lebih banyak.</>}
          {sisaTrial === 0 && isCloudConnected && (
            <div className="mt-2 p-2 rounded-lg bg-[#dc2626]/10 text-[#b91c1c] text-[0.72rem] font-semibold">
              Masa coba selesai. Data di cloud akan dihapus dalam {cloudHapusDalamHari()} hari kalau tidak berlangganan. Data di HP tetap aman.
            </div>
          )}
        </div>
      )}

      {berbayar && <KodeTeman email={teacher?.email || ""} />}

      {realTier !== Tier.PRO && (
        <button
          onClick={() => setActivePage(PageName.UPGRADE)}
          className="w-full flex items-center justify-center gap-[6px] py-[10px] rounded-[10px] text-white font-bold text-[0.82rem] cursor-pointer mb-3 border-none"
          style={{ background: tier === Tier.PLUS ? "linear-gradient(135deg, #f59e0b, #d97706)" : gradasi }}
        >
          <ArrowUpCircle size={15} />
          {tier === Tier.PLUS ? `Upgrade ke PRO, ${PRO_PRICE}` : `Lihat paket, mulai ${PLUS_PRICE}`}
        </button>
      )}

      <FormKode berbayar={berbayar} onAktif={setInfo} />
      {!isCloudConnected && <HubungkanCloud trial={sisaTrial > 0} />}
    </Kartu>
  );
}

/** Info lisensi dari HP. Kalau hilang (HP baru / update), dipulihkan dari server lewat email guru. */
function useLisensi() {
  const { teacher, refreshTeacher } = useApp();
  const { setCloudEmail } = useCloudAuth();
  const [info, setInfo] = useState<InfoLisensi | null>(null);

  useEffect(() => {
    if (!teacher) return;
    let batal = false;

    const pulihkan = async (): Promise<boolean> => {
      const email = teacher.email?.toLowerCase().trim();
      if (!email) return false;
      const server = await licenseService.lookupByEmail(email);
      if (!server.found || !server.tanggalBerakhir) return false;
      const license: License = {
        id: generateId(),
        guruId: teacher.id,
        emailAktivasi: teacher.email,
        kodeLisensi: "AUTO-RECOVERED",
        tanggalAktivasi: Date.now(),
        tanggalBerakhir: server.tanggalBerakhir,
        statusLisensi: "Aktif",
        tier: server.tier === Tier.PLUS ? Tier.PLUS : Tier.PRO,
      };
      await licenseRepo.save(license);
      const t = await teacherRepo.get();
      if (t && t.tier !== license.tier) {
        await teacherRepo.update(t.id, { ...t, tier: license.tier ?? Tier.PRO });
        await refreshTeacher();
      }
      setCloudEmail(email);
      return true;
    };

    const muat = async () => {
      let status = await licenseService.getStatus(teacher.id);
      if (!batal && !status.aktif) {
        const pulih = await pulihkan().catch((err) => {
          console.error("Auto-recover license failed:", err);
          return false;
        });
        if (pulih) status = await licenseService.getStatus(teacher.id);
      }
      if (!batal) setInfo(status);
    };

    muat().catch((err) => {
      console.error("Load license failed:", err);
      if (!batal) setInfo(null);
    });
    return () => { batal = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacher?.id, teacher?.tier, teacher?.email]);

  return [info, setInfo] as const;
}

function StatusLisensi({ info }: { info: InfoLisensi }) {
  const { tier } = useApp();
  return (
    <div className="mb-3 space-y-1 text-[0.74rem]">
      <div className="flex gap-2">
        <CalendarCheck size={13} className="text-[var(--text-light)] flex-shrink-0 mt-[1px]" />
        <span className="text-[var(--text)]">{tierLabel(tier)} berlaku sampai <b>{info.berakhir}</b></span>
      </div>
      {info.daysRemaining !== undefined && (
        <div className="flex gap-2">
          <Clock size={13} className="text-[var(--text-light)] flex-shrink-0 mt-[1px]" />
          <span className={info.isExpiring ? "text-[#b45309] font-semibold" : "text-[var(--text)]"}>{info.daysRemaining} hari tersisa</span>
        </div>
      )}
      {info.isExpiring && (
        <div className="bg-[#fef3c7] rounded-lg p-2 mt-2 border border-[#fbbf24] flex items-start gap-2 text-[0.7rem] text-[#78350f]">
          <AlertTriangle size={14} className="text-[#b45309] flex-shrink-0 mt-[1px]" />
          Lisensi hampir habis. Masukkan kode baru di bawah supaya fitur tidak terputus.
        </div>
      )}
    </div>
  );
}

function FormKode({ berbayar, onAktif }: { berbayar: boolean; onAktif: (info: InfoLisensi) => void }) {
  const { teacher, refreshTeacher } = useApp();
  const { toast } = useToast();
  const [email, setEmail] = useState(teacher?.email || "");
  const [kode, setKode] = useState("");
  const [proses, setProses] = useState(false);

  const unggahAwal = async (cloudEmail: string) => {
    toast("⏳ Mengupload data ke cloud...");
    try {
      const n = await syncService.initialUpload(cloudEmail);
      toast(n > 0 ? `✅ ${n} data berhasil di-upload ke cloud` : "☁️ Cloud sync aktif (tidak ada data untuk di-upload)");
    } catch (error) {
      console.error("Initial upload failed:", error);
      toast("⚠️ Upload gagal, akan dicoba lagi otomatis");
    }
    setTimeout(() => window.location.reload(), 1500);
  };

  const kirim = async () => {
    if (!teacher) return;
    setProses(true);
    try {
      const hasil: any = berbayar
        ? await licenseService.renew(teacher.id, teacher.email, kode.trim())
        : await licenseService.activate(email.trim(), kode.trim(), teacher.id);
      toast(hasil.message);
      if (!hasil.success) return;
      setKode("");
      await refreshTeacher();
      onAktif(await licenseService.getStatus(teacher.id));
      if (!berbayar && hasil.cloudEmail) await unggahAwal(hasil.cloudEmail);
    } finally {
      setProses(false);
    }
  };

  return (
    <div className="border-t border-[var(--border)] pt-3">
      <div className="text-[0.72rem] font-bold text-[var(--text)] mb-1 flex items-center gap-[4px]">
        <Key size={13} /> {berbayar ? "Perpanjang lisensi" : "Aktivasi Lisensi"}
      </div>
      <div className="text-[0.66rem] text-[var(--text-light)] mb-2">
        Masukkan kode yang kamu terima setelah membeli (BGY-PS-PLUS-… atau BGY-PS-PRO-…).
      </div>
      {!berbayar && (
        <input type="email" aria-label="Email saat membeli" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email saat membeli" className={`${inputCls} mb-2`} />
      )}
      <input aria-label="Kode lisensi" value={kode} onChange={(e) => setKode(e.target.value)} placeholder="BGY-PS-PRO-XXXXXXXX" className={`${inputCls} mb-2 uppercase`} />
      <button
        onClick={kirim}
        disabled={proses || !kode.trim() || (!berbayar && !email.trim())}
        className="w-full flex items-center justify-center gap-[6px] py-[10px] rounded-[10px] border-[1.5px] border-[#0ea5a0] text-[#0ea5a0] font-bold text-[0.82rem] cursor-pointer disabled:opacity-50 bg-transparent"
      >
        <Key size={14} />
        {berbayar ? (proses ? "Memperpanjang..." : "Perpanjang 1 Semester") : (proses ? "Mengaktifkan..." : "Aktivasi Lisensi")}
      </button>
    </div>
  );
}

/** Sambungkan HP ini ke akun cloud yang sudah ada (kode OTP lewat email). */
function HubungkanCloud({ trial }: { trial: boolean }) {
  const { teacher, refreshTeacher } = useApp();
  const { toast } = useToast();
  const [email, setEmail] = useState(teacher?.email || "");
  const [otpEmail, setOtpEmail] = useState<string | null>(null);
  const [menghubungkan, setMenghubungkan] = useState(false);

  const mulai = () => {
    const alamat = email.trim().toLowerCase();
    if (!alamat.includes("@")) { toast("❌ Email tidak valid"); return; }
    setOtpEmail(alamat);
  };

  // Dipanggil setelah email terverifikasi (OTP) dan perangkat lolos batas di server.
  const selesai = async (hasil: ConnectInfo, alamat: string) => {
    if (!teacher) return;
    setOtpEmail(null);
    setMenghubungkan(true);
    try {
      toast(await connectDevice(teacher, hasil, alamat));
      await refreshTeacher();
      setTimeout(() => window.location.reload(), 1500);
    } catch (error) {
      console.error("Device login error:", error);
      toast("❌ Gagal menghubungkan. Coba lagi.");
    } finally {
      setMenghubungkan(false);
    }
  };

  return (
    <details className="border-t border-[var(--border)] pt-3 mt-3">
      <summary className="text-[0.72rem] font-bold text-[var(--text)] cursor-pointer">
        <Upload size={13} className="inline mr-1" />
        {trial ? "Sudah PRO/PLUS di HP lain, atau simpan data ke cloud" : "Sudah PRO/PLUS di HP lain? Ambil data dari cloud"}
      </summary>
      <input type="email" aria-label="Email akun cloud" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email yang terdaftar PLUS/PRO" className={`${inputCls} my-2`} />
      <button
        onClick={mulai}
        disabled={menghubungkan || !email.trim()}
        className="w-full flex items-center justify-center gap-[6px] py-[10px] rounded-[10px] text-white font-bold text-[0.82rem] cursor-pointer disabled:opacity-60 border-none"
        style={{ background: gradasi }}
      >
        <Download size={15} /> {menghubungkan ? "Menghubungkan..." : "Hubungkan & ambil data"}
      </button>
      {otpEmail && <OtpVerify email={otpEmail} title="Hubungkan ke cloud" onConnected={selesai} onClose={() => setOtpEmail(null)} />}
    </details>
  );
}
