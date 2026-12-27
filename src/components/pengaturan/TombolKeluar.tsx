import { useState } from "react";
import { LogOut } from "lucide-react";
import { Sheet } from "@/components/shared/Sheet";
import { useToast } from "@/components/shared/Toast";
import { useAuth } from "@/contexts/AuthContext";
import { useCloudAuth } from "@/contexts/CloudAuthContext";
import { saveLogoutBackup } from "@/services/backup.service";
import { isDemoMode } from "@/services/demo.service";
import { syncService } from "@/services/sync.service";

export function TombolKeluar() {
  const { logout } = useAuth();
  const { isCloudConnected, cloudUser } = useCloudAuth();
  const { toast } = useToast();
  const [buka, setBuka] = useState(false);
  const [proses, setProses] = useState(false);
  const tutup = () => setBuka(false);

  const keluar = async () => {
    setProses(true);
    try {
      // Kirim perubahan terakhir dulu kalau terhubung cloud.
      if (isCloudConnected && cloudUser?.email) await syncService.incrementalSync(cloudUser.email);
      // Selalu simpan backup (file Download + salinan di HP) sebelum data dihapus — jangan bergantung pada status cloud.
      if (!isDemoMode()) {
        await saveLogoutBackup();
        toast("✅ File backup disimpan di folder Download");
        await new Promise((r) => setTimeout(r, 1200));
      }
      await logout();
    } catch (err) {
      console.error("Logout gagal:", err);
      toast("❌ Gagal keluar. Data tidak dihapus, coba lagi.");
      setProses(false);
    }
  };

  const tombol = "w-full py-[10px] rounded-[10px] font-bold text-[0.82rem] cursor-pointer border-[1.5px] disabled:opacity-60";
  return (
    <>
      <button onClick={() => setBuka(true)} className={`${tombol} mt-3 flex items-center justify-center gap-[6px] border-[#ef4444] text-[#ef4444] bg-transparent`}>
        <LogOut size={15} /> Keluar dari akun
      </button>
      {buka && (
        <Sheet label="Keluar dari akun?" onClose={proses ? undefined : tutup}>
          <div className="text-[0.9rem] font-bold mb-2 text-center">Keluar dari akun?</div>
          <p className="text-[var(--text-light)] text-[0.75rem] text-center mb-[14px]">
            Semua data di HP ini akan dihapus. Sebelum keluar, data disinkronkan (kalau terhubung cloud) dan file backup disimpan ke folder <b>Download</b>, bisa dipulihkan dari layar awal.
          </p>
          <div className="flex flex-col gap-2">
            <button onClick={keluar} disabled={proses} className={`${tombol} border-[#ef4444] bg-[#ef4444] text-white`}>{proses ? "Mengeluarkan..." : "Keluar"}</button>
            <button onClick={tutup} disabled={proses} className={`${tombol} border-[var(--border)] bg-[var(--card-bg)] text-[var(--text)]`}>Batal</button>
          </div>
        </Sheet>
      )}
    </>
  );
}
