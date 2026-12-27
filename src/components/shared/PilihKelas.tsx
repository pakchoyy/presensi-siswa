import { ChevronDown } from "lucide-react";
import { useApp } from "@/contexts/AppContext";
import { isKelasLocked } from "@/lib/features";

const CLASS_COLORS = ["#0ea5a0", "#f59e0b", "#8b5cf6", "#ef4444", "#3b82f6", "#10b981", "#f97316", "#ec4899"];

export function warnaKelas(index: number): string {
  return index >= 0 ? CLASS_COLORS[index % CLASS_COLORS.length] : CLASS_COLORS[0];
}

/** Pilihan kelas aktif. */
export function PilihKelas() {
  const { classrooms, activeClassroom, setActiveClassroom, tier } = useApp();
  const warna = warnaKelas(classrooms.findIndex((c) => c.id === activeClassroom?.id));

  return (
    <div className="relative flex-1 min-w-0">
      <select
        aria-label="Pilih kelas"
        value={activeClassroom?.id ?? ""}
        onChange={(e) => setActiveClassroom(classrooms.find((c) => c.id === Number(e.target.value)) ?? null)}
        className="appearance-none w-full min-h-[44px] pl-[10px] pr-8 border border-[var(--border)] rounded-xl text-[0.78rem] font-semibold cursor-pointer font-[inherit]"
        style={{ borderLeft: `4px solid ${warna}`, background: `${warna}0d`, color: warna }}
      >
        {!activeClassroom && <option value="" disabled>Pilih kelas</option>}
        {classrooms.map((c) => (
          <option key={c.id} value={c.id} className="bg-[var(--card-bg)] text-[var(--text)]">
            {c.nama}{isKelasLocked(c.id, classrooms, tier) ? " 🔒" : ""}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-light)] pointer-events-none" />
    </div>
  );
}
