import { useEffect, useState } from "react";
import { ChevronRight, Smartphone } from "lucide-react";
import { useApp } from "@/contexts/AppContext";
import { useCloudAuth } from "@/contexts/CloudAuthContext";
import { supabase } from "@/lib/supabase";
import { formatRelativeTime } from "@/lib/utils";
import { getSyncLog, type SyncLogEntry } from "@/services/sync.service";
import { PageName } from "@/types/enums";
import { Kartu } from "./ui";

interface Perangkat { id: number; device_id: string; device_name: string; last_active_at: number }

/** Status sinkron cloud. Tombol tarik/unggah manual ada di halaman Cloud Settings. */
export function SinkronCard() {
  const { setActivePage } = useApp();
  const { cloudUser } = useCloudAuth();
  const [perangkat, setPerangkat] = useState<Perangkat[]>([]);
  const [log, setLog] = useState(getSyncLog);
  const idPerangkatIni = localStorage.getItem("presensi_device_id");

  useEffect(() => {
    if (!cloudUser?.id) return;
    supabase.from("devices").select("id, device_id, device_name, last_active_at").eq("user_id", cloudUser.id)
      .then(({ data }) => setPerangkat(data || []));
  }, [cloudUser?.id]);

  useEffect(() => {
    const segarkan = () => setLog(getSyncLog());
    window.addEventListener("sync-log-updated", segarkan);
    return () => window.removeEventListener("sync-log-updated", segarkan);
  }, []);

  return (
    <Kartu ikon={<Smartphone size={15} className="text-[#0ea5a0]" />} judul={`Sinkron cloud: ${perangkat.length} perangkat`} warna="#22c55e">
      <div className="space-y-1 mb-3 text-[0.68rem] text-[var(--text-light)]">
        {perangkat.slice(0, 3).map((p) => (
          <div key={p.id} className="flex items-center gap-2">
            <span className="w-1 h-1 rounded-full bg-[#0ea5a0]" />
            {p.device_name} • {formatRelativeTime(p.last_active_at)}
            {p.device_id === idPerangkatIni && (
              <span className="ml-auto text-[0.58rem] font-bold bg-[#0ea5a0]/20 text-[#0ea5a0] px-1.5 py-0.5 rounded-full">Device ini</span>
            )}
          </div>
        ))}
        <div className="pt-1">Terhubung sebagai: {cloudUser?.email}</div>
      </div>

      {log && (!log.ok || !!log.uploaded || !!log.downloaded) && (
        <div
          className={`mb-3 text-[0.68rem] p-2 rounded-lg border ${
            log.ok
              ? "bg-green-100 dark:bg-green-900/30 border-green-200 dark:border-green-800 text-green-900 dark:text-green-200"
              : "bg-red-100 dark:bg-red-900/30 border-red-200 dark:border-red-800 text-red-900 dark:text-red-200"
          }`}
        >
          {ringkasLog(log)}
        </div>
      )}

      {log?.ok ? (
        <div className="text-[0.68rem] text-blue-800 dark:text-blue-200 mb-3 p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
          ✨ <b>Sync Otomatis Aktif</b><br />
          Data otomatis tersinkronisasi antar device saat kamu edit atau buka app (maksimal 5 menit delay).
        </div>
      ) : (
        <div className="text-[0.68rem] text-[#991b1b] mb-3 p-2 bg-[#fef2f2] border border-[#fecaca] rounded-lg">
          ⚠️ <b>Belum ada sinkron yang berhasil.</b> Data masih di HP ini, jangan keluar dulu.
        </div>
      )}

      <button
        onClick={() => setActivePage(PageName.CLOUD_SETTINGS)}
        className="w-full min-h-[44px] flex items-center justify-between px-3 rounded-lg border border-[var(--border)] bg-transparent text-[0.74rem] font-semibold text-[var(--text)] cursor-pointer"
      >
        Sinkron manual &amp; perangkat <ChevronRight size={15} className="text-[var(--text-light)]" />
      </button>
    </Kartu>
  );
}

const LABEL_AKSI: Record<string, string> = { upload: "Upload", download: "Tarik" };
const LABEL_TABEL: Record<string, string> = {
  schools: "sekolah",
  teachers: "guru",
  academicYears: "tahun ajaran",
  classrooms: "kelas",
  students: "siswa",
  attendanceSessions: "sesi",
  attendanceRecords: "catatan",
  calendarEntries: "kalender",
};

function ringkasLog(log: SyncLogEntry): string {
  const aksi = LABEL_AKSI[log.action] || "Sync";
  if (!log.ok) return `❌ ${aksi} gagal: ${log.error || "error tidak diketahui"}`;
  const rincian = Object.entries(log.detail || {}).map(([tabel, n]) => `${n} ${LABEL_TABEL[tabel] || tabel}`).join(" · ");
  return [`✅ ${aksi} OK`, log.uploaded && `${log.uploaded} ter-upload`, log.downloaded && `${log.downloaded} ter-download`]
    .filter(Boolean).join(" · ") + (rincian && ` (${rincian})`);
}
