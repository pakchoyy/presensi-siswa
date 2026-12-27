import { useEffect, useState } from "react";
import { ChevronRight, Gift, Smartphone, X } from "lucide-react";
import { UpgradePrompt } from "@/components/pro/UpgradePrompt";
import { LogoUpload } from "@/components/shared/LogoUpload";
import { useApp } from "@/contexts/AppContext";
import { useCloudAuth } from "@/contexts/CloudAuthContext";
import { canUse } from "@/lib/features";
import { isDemoMode } from "@/services/demo.service";
import { PageName, Tier } from "@/types/enums";
import { HariAktifCard } from "./HariAktifCard";
import { ModePresensiCard } from "./ModePresensiCard";
import { PaketCard } from "./PaketCard";
import { PeriodeAjaranCard } from "./PeriodeAjaranCard";
import { ProfilCard } from "./ProfilCard";
import { SinkronCard } from "./SinkronCard";
import { TombolKeluar } from "./TombolKeluar";
import { gradasi, JudulBagian } from "./ui";

export function PengaturanPage() {
  const { setActivePage, tier, realTier } = useApp();
  const { isCloudConnected } = useCloudAuth();
  const [alasanUpgrade, setAlasanUpgrade] = useState<string | null>(null);

  return (
    <div className="flex-1 px-[14px] pt-[14px] pb-[calc(100px+var(--ticker-h,0px))] lg:pb-4">
      <JudulBagian>Akun & Paket</JudulBagian>
      <ProfilCard />
      <PaketCard />

      <JudulBagian>Sekolah & Tahun Ajaran</JudulBagian>
      <PeriodeAjaranCard />
      <HariAktifCard />
      {canUse("logo_report", tier) && <LogoUpload editable={true} />}

      <JudulBagian>Cara Presensi</JudulBagian>
      <ModePresensiCard onUpgrade={setAlasanUpgrade} />

      {canUse("cloud_sync", tier) && isCloudConnected && (
        <>
          <JudulBagian>Data & Cloud</JudulBagian>
          <SinkronCard />
        </>
      )}

      {realTier === Tier.PRO && (
        <>
          <JudulBagian>Lainnya</JudulBagian>
          <button
            onClick={() => setActivePage(PageName.AFFILIATE)}
            className="w-full flex items-center gap-3 bg-[var(--card-bg)] rounded-xl border border-[#f59e0b]/40 p-[14px] mb-3 text-left cursor-pointer"
          >
            <Gift size={18} className="text-[#f59e0b] flex-shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block text-[0.85rem] font-bold text-[var(--text)]">Program Affiliate</span>
              <span className="block text-[0.7rem] text-[var(--text-light)]">Bagikan kodemu, dapat komisi + bonus masa aktif</span>
            </span>
            <ChevronRight size={16} className="text-[var(--text-light)]" />
          </button>
        </>
      )}

      <TombolKeluar />
      {realTier !== Tier.FREE && !isCloudConnected && <AjakanHubungkan />}

      {alasanUpgrade && (
        <UpgradePrompt reason={alasanUpgrade} currentTier={tier} onClose={() => setAlasanUpgrade(null)} onGoToUpgrade={() => setActivePage(PageName.UPGRADE)} />
      )}
    </div>
  );
}

/** Kartu kecil di atas navbar, sekali saja: paket aktif tapi email belum dihubungkan ke cloud. */
function AjakanHubungkan() {
  const [tampil, setTampil] = useState(false);

  useEffect(() => {
    if (localStorage.getItem("bgy_pro_sync_reminded") || isDemoMode()) return;
    const timer = setTimeout(() => setTampil(true), 800);
    return () => clearTimeout(timer);
  }, []);

  if (!tampil) return null;
  const tutup = () => {
    localStorage.setItem("bgy_pro_sync_reminded", "1");
    setTampil(false);
  };

  return (
    <div className="fixed left-1/2 -translate-x-1/2 bottom-[84px] lg:bottom-6 w-[calc(100%-24px)] max-w-[420px] z-[350]">
      <div className="bg-[var(--card-bg)] border border-[#0ea5a0]/40 rounded-2xl p-3 flex items-start gap-3 animate-slide-up" style={{ boxShadow: "var(--shadow-lg)" }}>
        <div className="w-9 h-9 rounded-full bg-[#0ea5a0]/10 flex items-center justify-center flex-shrink-0">
          <Smartphone size={18} className="text-[#0ea5a0]" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[0.8rem] font-bold text-[var(--text)]">Paket kamu sudah aktif 🎉</div>
          <p className="text-[0.7rem] text-[var(--text-light)] leading-snug mt-[2px]">Hubungkan email di kartu <b>Paket &amp; Lisensi</b> supaya data aman di cloud.</p>
          <button
            onClick={() => { tutup(); window.scrollTo({ top: 0, behavior: "smooth" }); }}
            className="mt-2 py-[7px] px-[12px] rounded-[9px] text-white font-bold text-[0.74rem] border-none cursor-pointer"
            style={{ background: gradasi }}
          >
            Hubungkan sekarang
          </button>
        </div>
        <button onClick={tutup} aria-label="Tutup" className="text-[var(--text-light)] bg-transparent border-none cursor-pointer p-1"><X size={16} /></button>
      </div>
    </div>
  );
}
