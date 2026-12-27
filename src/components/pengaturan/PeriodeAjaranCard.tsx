import { useEffect, useState } from "react";
import { Calendar, PenLine, Plus } from "lucide-react";
import { AksiForm } from "@/components/shared/Sheet";
import { useToast } from "@/components/shared/Toast";
import { useApp } from "@/contexts/AppContext";
import { generateId } from "@/lib/utils";
import { academicYearRepo } from "@/repositories/dexie/academic-year.repo";
import type { AcademicYear } from "@/types/entities";
import { Semester } from "@/types/enums";
import { inputCls, Kartu, Label } from "./ui";

export function PeriodeAjaranCard() {
  const { teacher } = useApp();
  const { toast } = useToast();
  const [aktif, setAktif] = useState<AcademicYear | undefined>();
  const [draf, setDraf] = useState<AcademicYear | null>(null); // terisi = sedang diedit
  const [menyimpan, setMenyimpan] = useState(false);

  useEffect(() => {
    academicYearRepo.getActive().then(setAktif);
  }, []);

  const simpan = async () => {
    if (!draf?.tanggalMulai || !draf.tanggalSelesai) return;
    setMenyimpan(true);
    try {
      await academicYearRepo.save(draf);
      setAktif(draf);
      setDraf(null);
      toast("✅ Periode ajaran berhasil disimpan");
    } catch {
      toast("❌ Gagal menyimpan. Coba lagi.");
    } finally {
      setMenyimpan(false);
    }
  };

  const tambahBaru = async () => {
    if (!teacher || !aktif) return;
    const [awal, akhir] = aktif.label.split("/");
    const mulai = parseInt(awal) + 1;
    const selesai = parseInt(akhir || awal) + 1;
    const baru: AcademicYear = {
      id: generateId(),
      label: `${mulai}/${selesai}`,
      tanggalMulai: `${mulai}-07-01`,
      tanggalSelesai: `${selesai}-06-30`,
      semesterAktif: new Date().getMonth() >= 6 ? Semester.GANJIL : Semester.GENAP,
      guruId: teacher.id,
    };
    await academicYearRepo.save(baru);
    setAktif(baru);
    toast(`✅ Ajaran baru "${baru.label}" dibuat`);
  };

  const tombol = "flex-1 py-[9px] rounded-[10px] font-bold text-[0.78rem] cursor-pointer flex items-center justify-center gap-1";

  return (
    <Kartu ikon={<Calendar size={15} />} judul="Periode Ajaran" warna="#f59e0b">
      <div className="text-[0.72rem] text-[var(--text-light)] mb-3">
        Atur tanggal mulai dan selesai tahun ajaran untuk menghitung rekap kehadiran.
      </div>
      {draf ? (
        <>
          <Label teks="Label">
            <input value={draf.label} onChange={(e) => setDraf({ ...draf, label: e.target.value })} className={inputCls} />
          </Label>
          <div className="grid grid-cols-2 gap-2">
            <Label teks="Tanggal Mulai">
              <input type="date" value={draf.tanggalMulai} onChange={(e) => setDraf({ ...draf, tanggalMulai: e.target.value })} className={inputCls} />
            </Label>
            <Label teks="Tanggal Selesai">
              <input type="date" value={draf.tanggalSelesai} onChange={(e) => setDraf({ ...draf, tanggalSelesai: e.target.value })} className={inputCls} />
            </Label>
          </div>
          <AksiForm onBatal={() => setDraf(null)} onSimpan={simpan} sibuk={menyimpan} />
        </>
      ) : (
        <>
          <dl className="grid grid-cols-[80px_1fr] gap-x-2 gap-y-1 mb-3 text-[0.74rem] text-[var(--text)]">
            <dt className="text-[var(--text-light)]">Label:</dt><dd className="font-semibold">{aktif?.label || "-"}</dd>
            <dt className="text-[var(--text-light)]">Mulai:</dt><dd>{aktif?.tanggalMulai || "-"}</dd>
            <dt className="text-[var(--text-light)]">Selesai:</dt><dd>{aktif?.tanggalSelesai || "-"}</dd>
            <dt className="text-[var(--text-light)]">Semester:</dt><dd className="font-semibold">{aktif?.semesterAktif || "-"}</dd>
          </dl>
          <div className="flex gap-2">
            <button onClick={() => aktif && setDraf(aktif)} className={`${tombol} border border-[var(--border)] text-[var(--text)] bg-transparent`}><PenLine size={13} /> Edit</button>
            <button onClick={tambahBaru} className={`${tombol} border-none bg-[#0ea5a0] text-white`}><Plus size={13} /> Ajaran Baru</button>
          </div>
        </>
      )}
    </Kartu>
  );
}
