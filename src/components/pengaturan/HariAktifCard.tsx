import { useEffect } from "react";
import { Calendar } from "lucide-react";
import { useToast } from "@/components/shared/Toast";
import { useApp } from "@/contexts/AppContext";
import { supabase } from "@/lib/supabase";
import { getActiveDays } from "@/lib/utils";
import { teacherRepo } from "@/repositories/dexie/teacher.repo";
import { pullHariAktif } from "@/services/sync.service";
import { Kartu, pilihanCls } from "./ui";

const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const PILIHAN = [
  { mode: "Senin-Jumat", label: "Senin - Jumat", ket: "Sabtu & Minggu: tidak masuk presensi, merah di kalender" },
  { mode: "Senin-Sabtu", label: "Senin - Sabtu", ket: "Minggu: tidak masuk presensi, merah di kalender" },
  { mode: "Kustom", label: "Custom", ket: "Hari yang tidak aktif: tidak masuk presensi, merah di kalender" },
];

/** Hari yang masuk presensi. Tersimpan di data guru, dan di akun (teacher_settings) supaya sama di semua HP. */
export function HariAktifCard() {
  const { teacher, refreshTeacher } = useApp();
  const { toast } = useToast();
  const mode = teacher?.hariAktifMode || localStorage.getItem("bgy_hari_aktif") || "Senin-Sabtu";
  const hari = getActiveDays(teacher ?? undefined);

  useEffect(() => {
    if (teacher?.email) pullHariAktif(teacher.email).then(refreshTeacher).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacher?.id]);

  const simpan = async (modeBaru: string, hariBaru: number[]) => {
    if (!teacher) return;
    if (hariBaru.length === 0) { toast("Pilih minimal satu hari"); return; }
    const custom = [...hariBaru].sort().join(",");
    localStorage.setItem("bgy_hari_aktif", modeBaru);
    localStorage.setItem("bgy_hari_aktif_custom", custom);
    await teacherRepo.update(teacher.id, { ...teacher, hariAktifMode: modeBaru, hariAktifCustom: custom });
    await refreshTeacher();
    toast(`Hari aktif: ${modeBaru === "Kustom" ? custom.split(",").map((d) => HARI[Number(d)]).join(", ") : PILIHAN.find((p) => p.mode === modeBaru)!.label}`);
    if (teacher.email) {
      await supabase.from("teacher_settings").upsert(
        { email: teacher.email.toLowerCase().trim(), hari_aktif_mode: modeBaru, hari_aktif_custom: custom, updated_at: Date.now() },
        { onConflict: "email" }
      );
    }
  };

  const hariUntuk = (m: string) => (m === "Senin-Jumat" ? [1, 2, 3, 4, 5] : m === "Senin-Sabtu" ? [1, 2, 3, 4, 5, 6] : hari);

  return (
    <Kartu ikon={<Calendar size={15} />} judul="Hari Aktif" warna="#f59e0b">
      <div className="text-[0.72rem] text-[var(--text-light)] mb-3">
        Pilih hari yang masuk presensi. Hari tidak aktif akan ditandai merah di kalender.
      </div>
      <div className="grid grid-cols-3 gap-2 mb-3">
        {PILIHAN.map((p) => (
          <button key={p.mode} onClick={() => simpan(p.mode, hariUntuk(p.mode))} aria-pressed={mode === p.mode} className={pilihanCls(mode === p.mode)}>
            {p.label}
          </button>
        ))}
      </div>
      {mode === "Kustom" && (
        <div className="grid grid-cols-7 gap-1.5 mb-3">
          {HARI.map((label, i) => {
            const aktif = hari.includes(i);
            return (
              <button
                key={i}
                onClick={() => simpan("Kustom", aktif ? hari.filter((d) => d !== i) : [...hari, i])}
                aria-pressed={aktif}
                className={`py-2 rounded-lg text-[0.72rem] font-bold border-[1.5px] cursor-pointer ${aktif ? "border-[#0ea5a0] bg-[#0ea5a0] text-white" : "border-[var(--border)] bg-[var(--card-bg)] text-[var(--text-light)]"}`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
      <div className="text-[0.65rem] text-[var(--text-light)]">{PILIHAN.find((p) => p.mode === mode)?.ket}</div>
    </Kartu>
  );
}
