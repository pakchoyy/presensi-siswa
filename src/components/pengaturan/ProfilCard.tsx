import { useState } from "react";
import { Crown, PenLine, School, Settings } from "lucide-react";
import { AksiForm } from "@/components/shared/Sheet";
import { useToast } from "@/components/shared/Toast";
import { useApp } from "@/contexts/AppContext";
import { tierLabel, trialDaysRemaining } from "@/lib/features";
import { schoolRepo } from "@/repositories/dexie/school.repo";
import { teacherRepo } from "@/repositories/dexie/teacher.repo";
import { Jenjang, Tier } from "@/types/enums";
import { gradasi, inputCls, Kartu, Label, pilihanCls } from "./ui";

/** Nama guru, sekolah, dan paket yang sedang dipakai. */
export function ProfilCard() {
  const { teacher, school, tier, realTier } = useApp();
  const [edit, setEdit] = useState(false);
  const sisaTrial = realTier === Tier.FREE ? trialDaysRemaining() : 0;

  const lencana = "inline-flex items-center gap-1 px-2 py-1 rounded-full text-[0.65rem] font-bold border";
  const emas = "bg-[#f59e0b]/10 text-[#b45309] border-[#f59e0b]/30";
  const tombolEdit = (label: string) => (
    <button onClick={() => setEdit(true)} className="text-[#0ea5a0] bg-transparent border-none cursor-pointer p-0" aria-label={label}>
      <PenLine size={13} />
    </button>
  );

  return (
    <>
      <Kartu ikon={<Settings size={15} />} judul="Pengaturan Akun">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-full text-white flex items-center justify-center font-bold text-[0.9rem]" style={{ background: gradasi }}>
            {teacher?.nama?.charAt(0)?.toUpperCase() || "G"}
          </div>
          <div>
            <div className="text-[0.85rem] font-bold text-[var(--text)] flex items-center gap-2">{teacher?.nama} {tombolEdit("Ubah nama")}</div>
            <div className="text-[0.7rem] text-[var(--text-light)]">{teacher?.email}</div>
          </div>
          <div className="ml-auto">
            {realTier !== Tier.FREE ? (
              <span className={`${lencana} ${tier === Tier.PRO ? emas : "bg-[#0ea5a0]/10 text-[#0ea5a0] border-[#0ea5a0]/20"}`}><Crown size={11} /> {tierLabel(tier)}</span>
            ) : sisaTrial > 0 ? (
              <span className={`${lencana} ${emas}`}>PRO Trial · sisa {sisaTrial} hari</span>
            ) : (
              <span className={`${lencana} bg-[var(--input-bg)] text-[var(--text-light)] border-[var(--border)]`}>FREE</span>
            )}
          </div>
        </div>
        <div className="text-[0.72rem] text-[var(--text-light)] flex items-center gap-2">
          Sekolah: {school?.nama || "-"} ({school?.jenjang || "-"}) {tombolEdit("Ubah sekolah")}
        </div>
      </Kartu>
      {edit && <FormProfil onSelesai={() => setEdit(false)} />}
    </>
  );
}

function FormProfil({ onSelesai }: { onSelesai: () => void }) {
  const { teacher, school, refreshClassrooms } = useApp();
  const { toast } = useToast();
  const [namaGuru, setNamaGuru] = useState(teacher?.nama || "");
  const [namaSekolah, setNamaSekolah] = useState(school?.nama || "");
  const [jenjang, setJenjang] = useState<Jenjang>(school?.jenjang || Jenjang.SD);
  const [menyimpan, setMenyimpan] = useState(false);

  const simpan = async () => {
    if (!namaGuru.trim()) { toast("Nama kamu tidak boleh kosong"); return; }
    if (!school || !namaSekolah.trim()) { toast("Nama sekolah tidak boleh kosong"); return; }
    setMenyimpan(true);
    try {
      await schoolRepo.save({ ...school, nama: namaSekolah.trim(), jenjang, diubahPada: Date.now() });
      if (teacher && namaGuru.trim() !== teacher.nama) {
        await teacherRepo.update(teacher.id, { ...teacher, nama: namaGuru.trim(), diubahPada: Date.now() });
      }
      await refreshClassrooms(); // ikut memuat ulang sekolah & guru
      toast("✅ Profil diperbarui");
      onSelesai();
    } catch {
      toast("❌ Gagal menyimpan. Coba lagi.");
      setMenyimpan(false);
    }
  };

  return (
    <Kartu ikon={<School size={15} />} judul="Edit Profil & Sekolah">
      <Label teks="Nama Kamu">
        <input value={namaGuru} onChange={(e) => setNamaGuru(e.target.value)} maxLength={80} className={inputCls} />
      </Label>
      <Label teks="Nama Sekolah">
        <input value={namaSekolah} onChange={(e) => setNamaSekolah(e.target.value)} className={inputCls} />
      </Label>
      <div className="text-[0.65rem] font-bold text-[var(--text-light)] mb-1 uppercase">Jenjang</div>
      <div className="grid grid-cols-3 gap-2 mb-3">
        {[Jenjang.SD, Jenjang.SMP, Jenjang.SMA].map((j) => (
          <button key={j} onClick={() => setJenjang(j)} aria-pressed={jenjang === j} className={pilihanCls(jenjang === j)}>{j}</button>
        ))}
      </div>
      <AksiForm onBatal={onSelesai} onSimpan={simpan} sibuk={menyimpan} />
    </Kartu>
  );
}
