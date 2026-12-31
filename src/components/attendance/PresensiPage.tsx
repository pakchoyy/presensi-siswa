import { useState, useEffect, useCallback, useRef, lazy, Suspense } from "react";
import { useApp } from "@/contexts/AppContext";
import { useToast } from "@/components/shared/Toast";
import { attendanceService } from "@/services/attendance.service";
import { studentRepo } from "@/repositories/dexie/student.repo";
import { classroomRepo } from "@/repositories/dexie/classroom.repo";
import type { Student, AttendanceRecord, Classroom } from "@/types/entities";
import { AttendanceStatus, CalendarEntryType, PageName } from "@/types/enums";
import { db } from "@/repositories/dexie/db";
import { DateNavigator } from "./DateNavigator";
import { StudentRow } from "./StudentRow";
import { showConfirmDialog } from "@/components/shared/ConfirmDialog";
import { PilihKelas } from "@/components/shared/PilihKelas";
import { StatusSheet } from "./StatusSheet";
import { RingkasanBar } from "@/components/layout/RingkasanBar";
import { LaporWali } from "./LaporWali";
import { academicYearRepo } from "@/repositories/dexie/academic-year.repo";
import { formatTanggalPanjang, formatKelasLabel, todayStr, semesterDari, tahunAwalAjaran, isDayActive, recordIdFrom } from "@/lib/utils";
import { Info, ChevronDown, Plus, CalendarRange, Search, X, TrendingUp, QrCode, Trash2 } from "lucide-react";
const QrScanner = lazy(() => import("./QrScanner").then((m) => ({ default: m.QrScanner })));
import { isQrActive, isPjjActive, isKelasLocked, QR_MODE_EVENT } from "@/lib/features";
import { Lock, AlertTriangle } from "lucide-react";
import { STATUS_LABEL } from "@/lib/constants";
import { getAttention } from "@/lib/attention";
import { Tier } from "@/types/enums";
import { AnnouncementCard } from "@/components/shared/AnnouncementCard";


const BULAN_SINGKAT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function isWeekend(dateStr: string): boolean {
  const d = new Date(dateStr + "T00:00:00");
  return !isDayActive(d.getDay());
}

export function PresensiPage() {
  const { activeClassroom, tanggalAktif, setActivePage, classrooms, teacher, tier, school, refreshClassrooms } = useApp();
  const { toast } = useToast();

  const [students, setStudents] = useState<Student[]>([]);
  const [records, setRecords] = useState<Map<number, AttendanceRecord>>(new Map());
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [loading, setLoading] = useState(false);
  const [dataReady, setDataReady] = useState(false);
  const [searchSiswa, setSearchSiswa] = useState("");

  // Tren kehadiran bulan ini vs bulan lalu
  const [perhatian, setPerhatian] = useState(0);
  const [tren, setTren] = useState<{ label: string; p: number; labelPrev: string; pPrev: number; diff: number } | null>(null);

  // Academic year
  const [activeAy, setActiveAy] = useState<{ tanggalMulai: string; tanggalSelesai: string } | null>(null);

  // Hari libur dari kalender (selain akhir pekan / hari non-aktif)
  const [liburKalender, setLiburKalender] = useState<string | null>(null);

  // State for "Sejak Awal Ajaran" ringkasan
  const [rekapAjaran, setRekapAjaran] = useState<Record<number, Record<string, number>> | null>(null);
  const [totalHariAjaran, setTotalHariAjaran] = useState(0);
  const [showRekapAjaran, setShowRekapAjaran] = useState(false);
  const [loadingRekap, setLoadingRekap] = useState(false);
  const [semesterOnly, setSemesterOnly] = useState(true);

  const [showQrScanner, setShowQrScanner] = useState(false);
  const [lastScanned, setLastScanned] = useState<{ nama: string; status: string } | null>(null);
  const [, setForceUpdate] = useState(0);

  const isLibur = isWeekend(tanggalAktif) || !!liburKalender;
  const isSebelumPeriode = activeAy ? tanggalAktif < activeAy.tanggalMulai : false;
  const isSesudahPeriode = activeAy ? tanggalAktif > activeAy.tanggalSelesai : false;
  const diLuarPeriode = isSebelumPeriode || isSesudahPeriode;

  // Tombol "Scan QR" di navbar (Mode QR): buka pemindai begitu data kelas siap.
  const [scanReq, setScanReq] = useState(0);
  useEffect(() => {
    const onReq = () => setScanReq((n) => n + 1);
    window.addEventListener("bgy-open-scan", onReq);
    return () => window.removeEventListener("bgy-open-scan", onReq);
  }, []);
  useEffect(() => {
    // Hanya permintaan baru dari tombol navbar (maks. 8 detik) yang membuka kamera,
    // supaya menyalakan Mode QR di menu tidak ikut membuka pemindai.
    const at = Number(sessionStorage.getItem("bgy_open_scan") || 0);
    if (!at) return;
    if (Date.now() - at > 8000 || !isQrActive(tier)) { sessionStorage.removeItem("bgy_open_scan"); return; }
    if (!dataReady || loading) return;
    sessionStorage.removeItem("bgy_open_scan");
    if (!activeClassroom || students.length === 0) { toast("Belum ada siswa di kelas ini untuk di-scan"); return; }
    if (isLibur || diLuarPeriode) { toast("Hari ini bukan hari presensi"); return; }
    setLastScanned(null);
    setShowQrScanner(true);
  }, [scanReq, dataReady, loading, activeClassroom, students.length, isLibur, diLuarPeriode, tier]);
  const isAbsenMandiri = !!activeClassroom?.allowSiswaAbsenMandiri;
  // untuk kelas mandiri (siswa absen sendiri) jangan auto-Hadir, biar "belum absen" kelihatan
  const [autoHadirPref, setAutoHadirPref] = useState(() => localStorage.getItem("bgy_auto_hadir") !== "0");
  // Mode QR mematikan Auto Hadir; ikuti perubahannya tanpa perlu muat ulang.
  useEffect(() => {
    const sync = () => setAutoHadirPref(localStorage.getItem("bgy_auto_hadir") !== "0");
    window.addEventListener(QR_MODE_EVENT, sync);
    return () => window.removeEventListener(QR_MODE_EVENT, sync);
  }, []);
  const [tipSeen, setTipSeen] = useState(() => localStorage.getItem("bgy_tip_klik_seen") === "1");
  const dismissTip = () => {
    localStorage.setItem("bgy_tip_klik_seen", "1");
    setTipSeen(true);
  };

  // Cek apakah tanggal aktif ditandai "Hari Libur" di kalender
  const loadLiburKalender = useCallback(async () => {
    if (!tanggalAktif) return;
    const libur = await db.calendarEntries
      .where("tanggal")
      .equals(tanggalAktif)
      .filter((e) => e.jenis === CalendarEntryType.HARI_LIBUR)
      .first();
    setLiburKalender(libur ? libur.keterangan || "Hari Libur" : null);
  }, [tanggalAktif]);

  useEffect(() => {
    loadLiburKalender();
  }, [loadLiburKalender]);

  const nomorMuat = useRef(0);
  const loadData = useCallback(async (silent = false) => {
    const nomor = ++nomorMuat.current; // hasil muat tanggal/kelas lama diabaikan
    if (!activeClassroom || isLibur || diLuarPeriode) {
      setLoading(false);
      setDataReady(true);
      return;
    }
    
    if (!activeClassroom.id || !tanggalAktif) {
      console.error('loadData: missing required params', { activeClassroom, tanggalAktif });
      setLoading(false);
      return;
    }

    if (!silent) setLoading(true);

    try {
      const [siswa, result] = await Promise.all([
        studentRepo.getByClass(activeClassroom.id),
        attendanceService.bukaSesiPresensi(activeClassroom.id, tanggalAktif),
      ]);
      if (nomor !== nomorMuat.current) return;

      setStudents(siswa);
      setSessionId(result.session.id);

      const map = new Map<number, AttendanceRecord>();
      for (const r of result.records) {
        map.set(r.siswaId, r);
      }
      setRecords(map);
    } catch (error) {
      console.error('loadData failed:', error);
      if (nomor === nomorMuat.current) toast('Gagal memuat data presensi');
    } finally {
      if (nomor === nomorMuat.current) {
        setLoading(false);
        setDataReady(true);
      }
    }
  }, [activeClassroom, tanggalAktif, isLibur, diLuarPeriode, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const kelasLocked = isKelasLocked(activeClassroom?.id, classrooms, tier);

  useEffect(() => {
    const onDataCloud = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.dariCloud && detail.tables.some((t: string) => ["attendanceSessions", "attendanceRecords", "students"].includes(t))) {
        loadData(true);
      }
    };
    window.addEventListener("data-changed", onDataCloud);
    return () => window.removeEventListener("data-changed", onDataCloud);
  }, [loadData]);

  // untuk kelas mandiri: polling 10 detik sebagai fallback kalau realtime belum aktif
  useEffect(() => {
    if (!isAbsenMandiri || isLibur || diLuarPeriode) return;
    const iv = setInterval(() => loadData(true), 10000);
    return () => clearInterval(iv);
  }, [isAbsenMandiri, isLibur, diLuarPeriode, loadData]);

  useEffect(() => {
    academicYearRepo.getActive().then((ay) => {
      if (ay) setActiveAy({ tanggalMulai: ay.tanggalMulai, tanggalSelesai: ay.tanggalSelesai });
    });
  }, []);

  const getRekapRange = useCallback((start: string, end: string) => {
    const year = tahunAwalAjaran(start);
    const today = todayStr();
    const semester = semesterDari(today);
    let rangeStart = start;
    let rangeEnd = end < today ? end : today;
    if (semester === "Ganjil") {
      const s = `${year}-07-01`;
      const e = `${year}-12-31`;
      rangeStart = s > start ? s : start;
      rangeEnd = e < end ? e : end;
    } else if (semester === "Genap") {
      const s = `${year + 1}-01-01`;
      const e = `${year + 1}-06-30`;
      rangeStart = s > start ? s : start;
      rangeEnd = e < end ? e : end;
    }
    if (rangeEnd > today) rangeEnd = today;
    return { start: rangeStart, end: rangeEnd };
  }, []);

  const loadRekapAjaran = useCallback(async () => {
    if (!activeClassroom) return;
    setLoadingRekap(true);
    const ay = await academicYearRepo.getActive();
    if (!ay) { setLoadingRekap(false); return; }
    const today = todayStr();
    const range = semesterOnly
      ? getRekapRange(ay.tanggalMulai, ay.tanggalSelesai)
      : { start: ay.tanggalMulai, end: ay.tanggalSelesai < today ? ay.tanggalSelesai : today };
    const { rekap, totalHari } = await attendanceService.hitungRekap(activeClassroom.id, range.start, range.end);
    setRekapAjaran(rekap);
    setTotalHariAjaran(totalHari);
    setLoadingRekap(false);
  }, [activeClassroom, semesterOnly, getRekapRange]);

  useEffect(() => {
    loadRekapAjaran();
  }, [loadRekapAjaran]);

  /** Tampilan berubah dulu, lalu disimpan. Kalau gagal, status siswa itu dikembalikan. */
  const simpanStatus = async (siswaId: number, status: AttendanceStatus, catatan?: string): Promise<boolean> => {
    if (!sessionId || !activeClassroom) return false;
    const sebelum = records.get(siswaId);
    const baru: AttendanceRecord = {
      // Id deterministik, sama dengan yang dipakai ubahStatus saat disimpan
      id: sebelum?.id ?? recordIdFrom(sessionId, siswaId),
      sesiId: sessionId,
      siswaId,
      status,
      catatan,
      diubahPada: Date.now(),
    };
    setRecords((prev) => new Map(prev).set(siswaId, baru));
    try {
      await attendanceService.pastikanSesi(activeClassroom.id, tanggalAktif);
      await attendanceService.ubahStatus(sessionId, siswaId, status, catatan);
      return true;
    } catch (error) {
      console.error("simpanStatus gagal:", error);
      setRecords((prev) => {
        if (prev.get(siswaId) !== baru) return prev; // sudah diubah lagi atau pindah tanggal
        const next = new Map(prev);
        if (sebelum) next.set(siswaId, sebelum);
        else next.delete(siswaId);
        return next;
      });
      toast("Status gagal disimpan, coba lagi", "error");
      return false;
    }
  };

  const handleSelectStatus = async (status: AttendanceStatus, catatan?: string) => {
    if (!selectedStudent || !sessionId || kelasLocked) return;
    setSelectedStudent(null);
    if (await simpanStatus(selectedStudent.id, status, catatan)) toast(`Status disimpan — ${STATUS_LABEL[status]}`);
  };

  // Hanya status yang benar-benar tersimpan, supaya layar ini selalu sama dengan Rekap.
  const getStatus = (siswaId: number): AttendanceStatus | undefined => records.get(siswaId)?.status;
  const jumlahKosong = students.filter((s) => !records.has(s.id)).length;
  const adaKosong = jumlahKosong > 0 && !isAbsenMandiri && !diLuarPeriode && !kelasLocked && dataReady && !loading;
  // Saklar mati: cukup saklarnya, menyalakannya sudah mengisi yang kosong.
  const tampilIsiHadir = adaKosong && (autoHadirPref || tanggalAktif > todayStr());

  const matikanAbsenMandiri = async () => {
    if (!activeClassroom) return;
    try {
      await classroomRepo.save({ ...activeClassroom, allowSiswaAbsenMandiri: false, diubahPada: Date.now() });
      await refreshClassrooms();
      toast("Absen Mandiri dimatikan untuk kelas ini");
    } catch {
      toast("Gagal mematikan Absen Mandiri, coba lagi", "error");
    }
  };

  const isiHadirKosong = async (pesanTambahan = "") => {
    if (!sessionId || !activeClassroom || kelasLocked) return;
    try {
      await attendanceService.pastikanSesi(activeClassroom.id, tanggalAktif);
      const jumlah = await attendanceService.isiHadirKosong(sessionId, students.map((s) => s.id));
      await loadData(true);
      loadRekapAjaran();
      loadTren();
      toast(`✅ ${jumlah} siswa diisi Hadir${pesanTambahan}`);
    } catch {
      toast("Gagal mengisi Hadir, coba lagi", "error");
    }
  };

  const kosongkanAbsen = async () => {
    if (!sessionId || !activeClassroom || kelasLocked) return;
    const jumlah = records.size;
    const ok = await showConfirmDialog({
      title: "Kosongkan absen?",
      message: `Absen ${jumlah} siswa ${formatKelasLabel(activeClassroom.nama)} pada ${formatTanggalPanjang(tanggalAktif)} akan dihapus, termasuk Sakit, Izin, dan catatannya. Tidak bisa dikembalikan.`,
      confirmText: "Ya, Kosongkan",
      danger: true,
    });
    if (!ok) return;
    try {
      await attendanceService.kosongkanSesi(sessionId, tanggalAktif);
      await loadData(true);
      loadRekapAjaran();
      loadTren();
      toast(`✅ Absen ${jumlah} siswa dikosongkan`);
    } catch {
      toast("Gagal mengosongkan absen, coba lagi", "error");
    }
  };

  /** Jalan pintas saklar di Pengaturan. ON langsung mengisi yang kosong; OFF tidak menghapus apa pun. */
  const toggleAutoHadir = () => {
    const next = !autoHadirPref;
    localStorage.setItem("bgy_auto_hadir", next ? "1" : "0");
    setAutoHadirPref(next);
    if (!next) toast("Hari-hari selanjutnya tidak terisi otomatis. Yang sudah terisi tetap aman");
    else if (adaKosong && tanggalAktif <= todayStr()) isiHadirKosong(". Hari-hari selanjutnya juga terisi otomatis");
    else toast("Hari-hari selanjutnya akan terisi Hadir otomatis");
  };

  const getCatatan = (siswaId: number): string | undefined => records.get(siswaId)?.catatan;

  const handleQrScan = (payload: { studentId?: number; token?: string }, pickedStatus?: string) => {
    if (!sessionId || kelasLocked) return;
    const student = payload.token
      ? students.find((s) => s.absenToken === payload.token)
      : students.find((s) => s.id === payload.studentId);
    if (!student) {
      setLastScanned({ nama: "Siswa tidak ditemukan", status: "QR tidak cocok dengan kelas ini" });
      return;
    }
    const status = (pickedStatus as AttendanceStatus) || AttendanceStatus.HADIR;
    const tercatat = records.get(student.id);
    const existing = tercatat?.status;
    if (existing && !pickedStatus) {
      setLastScanned({ nama: student.nama, status: `Sudah tercatat: ${STATUS_LABEL[existing]}` });
      return;
    }
    setLastScanned({ nama: student.nama, status: `${STATUS_LABEL[status]} ✓` });
    simpanStatus(student.id, status, tercatat?.catatan).then((ok) => {
      if (!ok) setLastScanned({ nama: student.nama, status: "Gagal disimpan, scan ulang" });
    });
  };

  // Filter siswa untuk pencarian
  const q = searchSiswa.trim().toLowerCase();
  const tampilSiswa = q
    ? students.filter((s) => s.nama.toLowerCase().includes(q))
    : students;

  // Hitung tren kehadiran bulan ini vs bulan lalu (% hadir)
  const loadTren = useCallback(async () => {
    if (!activeClassroom || students.length === 0) { setTren(null); return; }
    try {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const s1 = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
      const e1 = todayStr();
      const s2 = `${prev.getFullYear()}-${pad(prev.getMonth() + 1)}-01`;
      const e2 = `${prev.getFullYear()}-${pad(prev.getMonth() + 1)}-${pad(new Date(prev.getFullYear(), prev.getMonth() + 1, 0).getDate())}`;
      const [{ rekap: r1, totalHari: h1 }, { rekap: r2, totalHari: h2 }] = await Promise.all([
        attendanceService.hitungRekap(activeClassroom.id, s1, e1),
        attendanceService.hitungRekap(activeClassroom.id, s2, e2),
      ]);
      const sumH = (r: Record<number, Record<string, number>>) => {
        let H = 0;
        for (const st of students) H += r[st.id]?.H || 0;
        return H;
      };
      const p1 = h1 > 0 ? Math.round((sumH(r1) / (h1 * students.length)) * 100) : 0;
      const p2 = h2 > 0 ? Math.round((sumH(r2) / (h2 * students.length)) * 100) : 0;
      if (h1 === 0 && h2 === 0) { setTren(null); return; }
      setTren({
        label: BULAN_SINGKAT[now.getMonth()],
        p: p1,
        labelPrev: BULAN_SINGKAT[prev.getMonth()],
        pPrev: p2,
        diff: p1 - p2,
      });
    } catch {
      setTren(null);
    }
  }, [activeClassroom, students]);

  useEffect(() => {
    loadTren();
    if (activeClassroom && students.length) {
      getAttention(activeClassroom.id, students).then((x) => setPerhatian(x.length)).catch(() => setPerhatian(0));
    } else {
      setPerhatian(0);
    }
  }, [loadTren]);




  const counts: Record<AttendanceStatus, number> = {
    [AttendanceStatus.HADIR]: 0,
    [AttendanceStatus.SAKIT]: 0,
    [AttendanceStatus.IZIN]: 0,
    [AttendanceStatus.ALPHA]: 0,
    [AttendanceStatus.TERLAMBAT]: 0,
  };

  // Hitung dari siswa yang tampil, bukan semua record: record siswa nonaktif tidak ikut.
  for (const st of students) {
    const status = getStatus(st.id);
    if (status) counts[status]++;
  }

  return (
    <>
      <div className="flex-1 px-[14px] pt-[14px] pb-[calc(100px+var(--ticker-h,0px))] lg:pb-4">
        <AnnouncementCard />
        <DateNavigator />

        {classrooms.length > 1 && (
          <div className="flex gap-2 mb-3">
            <PilihKelas />
            <button
              onClick={() => setActivePage(PageName.SISWA)}
              aria-label="Tambah kelas"
              className="w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--card-bg)] text-[#0ea5a0] cursor-pointer"
            >
              <Plus size={16} />
            </button>
          </div>
        )}

        {/* Ganti tanggal/kelas: isi lama tetap tampil redup sampai data baru siap, supaya halaman tidak melompat */}
        <div className={loading ? "opacity-50 pointer-events-none" : undefined} aria-busy={loading}>
        <div className="mb-3">
          <RingkasanBar counts={counts} />
        </div>

        {activeClassroom && !isLibur && !diLuarPeriode && students.length > 0 && (
          <LaporWali
            kelas={activeClassroom}
            namaKelas={/^kelas/i.test(activeClassroom.nama) ? activeClassroom.nama : `Kelas ${activeClassroom.nama}`}
            namaSekolah={school?.nama}
            tanggal={tanggalAktif}
            siswa={students}
            statusDari={(id) => getStatus(id)}
          />
        )}

        {kelasLocked && (
          <div className="bg-[#fef3c7] border border-[#fbbf24] rounded-xl p-3 mb-3 flex items-center gap-2 text-[0.74rem] text-[#78350f]">
            <Lock size={15} className="flex-shrink-0" />
            <div className="flex-1">Paket FREE hanya bisa mengisi presensi <b>1 kelas</b>. Kelas ini bisa dilihat & direkap, tapi statusnya tidak bisa diubah.</div>
            <button onClick={() => setActivePage(PageName.UPGRADE)} className="px-[10px] py-[6px] rounded-lg bg-[#d97706] text-white font-bold text-[0.7rem] border-none cursor-pointer flex-shrink-0">Lihat Paket</button>
          </div>
        )}

        {/* QR mode help banner — one-time hint */}
        {activeClassroom && !isLibur && !diLuarPeriode && students.length > 0 && isQrActive(tier) && localStorage.getItem("bgy_qr_hint_seen") !== "1" && (
          <div className="bg-[rgba(14,165,160,0.08)] border border-[#0ea5a0]/30 rounded-xl p-3 mb-3 flex items-start gap-2">
            <QrCode size={16} className="text-[#0ea5a0] flex-shrink-0 mt-[2px]" />
            <div className="flex-1 text-[0.72rem] text-[var(--text)] leading-relaxed">
              <b>Mode QR aktif.</b> Cetak kartu QR di menu <b>Siswa</b>. Siswa scan pakai kamera HP sendiri untuk pilih status, atau guru ketuk tombol <b>Scan QR</b> di tengah navbar untuk tandai Hadir.
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                localStorage.setItem("bgy_qr_hint_seen", "1");
                setForceUpdate(f => f + 1);
              }}
              className="text-[var(--text-light)] text-[1rem] px-1 bg-transparent border-none cursor-pointer leading-none"
              aria-label="Tutup petunjuk"
            >
              ×
            </button>
          </div>
        )}

        {/* PJJ mode help banner — one-time hint */}
        {activeClassroom && !isLibur && !diLuarPeriode && students.length > 0 && isPjjActive(tier) && localStorage.getItem("bgy_pjj_hint_seen") !== "1" && (
          <div className="bg-[rgba(139,92,246,0.08)] border border-[#8b5cf6]/30 rounded-xl p-3 mb-3 flex items-start gap-2">
            <div className="flex-shrink-0 mt-[2px] text-[#8b5cf6]">💻</div>
            <div className="flex-1 text-[0.72rem] text-[var(--text)] leading-relaxed">
              <b>Mode PJJ aktif.</b> Aktifkan <b>Absen Mandiri</b> per kelas di menu <b>Siswa</b>, lalu bagikan link ke siswa — siswa absen sendiri dari rumah.
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                localStorage.setItem("bgy_pjj_hint_seen", "1");
                setForceUpdate(f => f + 1);
              }}
              className="text-[var(--text-light)] text-[1rem] px-1 bg-transparent border-none cursor-pointer leading-none"
              aria-label="Tutup petunjuk"
            >
              ×
            </button>
          </div>
        )}

        {/* Siswa dengan Alpha ≥ batas bulan ini → lihat di Rekap */}
        {perhatian > 0 && !isLibur && (
          <button
            onClick={() => setActivePage(PageName.REKAP)}
            className="w-full mb-2 flex items-center gap-2 px-[10px] min-h-[38px] rounded-xl border border-[#fca5a5] bg-[#fef2f2] dark:bg-[#450a0a]/40 text-[0.74rem] font-semibold text-[#b91c1c] dark:text-[#fca5a5] cursor-pointer"
          >
            <AlertTriangle size={14} className="flex-shrink-0" />
            {perhatian} siswa perlu perhatian (sering Alpha bulan ini)
            <span className="ml-auto underline">Lihat</span>
          </button>
        )}

        {/* Tren bulanan + rekap semester dalam satu baris */}
        {activeClassroom && !isLibur && (
          <div className="mb-3">
            <button
              onClick={() => setShowRekapAjaran(!showRekapAjaran)}
              className="w-full flex items-center gap-2 px-[10px] py-[9px] border border-[var(--border)] rounded-xl text-[0.72rem] font-semibold cursor-pointer"
              style={{ background: showRekapAjaran ? "var(--input-bg)" : "var(--card-bg)" }}
            >
              {tren ? (
                <span className="flex items-center gap-[5px] min-w-0">
                  <TrendingUp size={14} className="text-[#0ea5a0] flex-shrink-0" />
                  <span className="text-[var(--text-light)]">Kehadiran {tren.label}</span>
                  <b className="text-[#0ea5a0]">{tren.p}%</b>
                  {tren.pPrev > 0 && tren.diff !== 0 && (
                    <span style={{ color: tren.diff > 0 ? "#16a34a" : "#dc2626" }}>
                      {tren.diff > 0 ? "▲" : "▼"}{Math.abs(tren.diff)}%
                    </span>
                  )}
                </span>
              ) : (
                <CalendarRange size={14} className="text-[#0ea5a0]" />
              )}
              <span className="flex-1" />
              <span className="text-[var(--text)] truncate">
                {semesterOnly && activeAy ? `Semester ${semesterDari(todayStr())}` : "Tahun ajaran"}
              </span>
              {loadingRekap ? (
                <span className="w-4 h-4 border-2 border-[var(--border)] border-t-[#0ea5a0] rounded-full animate-spin" />
              ) : rekapAjaran ? (
                <span className="text-[0.68rem] text-[var(--text-light)]">· {totalHariAjaran} hari</span>
              ) : null}
              <ChevronDown size={13} className={`text-[var(--text-light)] transition-transform flex-shrink-0 ${showRekapAjaran ? "rotate-180" : ""}`} />
            </button>

            {showRekapAjaran && rekapAjaran && (
              <div className="mt-1 border border-[var(--border)] rounded-xl p-3 animate-fade-in" style={{ background: "var(--card-bg)" }}>
                {/* Semester/Tahun toggle */}
                <div className="flex gap-2 mb-3">
                  <button
                    onClick={() => { if (!semesterOnly) { setSemesterOnly(true); } }}
                    className={`flex-1 py-[6px] rounded-[8px] text-[0.68rem] font-bold border cursor-pointer ${
                      semesterOnly
                        ? "border-[#0ea5a0] bg-[rgba(14,165,160,0.1)] text-[#0ea5a0]"
                        : "border-[var(--border)] bg-transparent text-[var(--text-light)]"
                    }`}
                  >
                    Semester {semesterDari(todayStr())}
                  </button>
                  <button
                    onClick={() => { if (semesterOnly) { setSemesterOnly(false); } }}
                    className={`flex-1 py-[6px] rounded-[8px] text-[0.68rem] font-bold border cursor-pointer ${
                      !semesterOnly
                        ? "border-[#0ea5a0] bg-[rgba(14,165,160,0.1)] text-[#0ea5a0]"
                        : "border-[var(--border)] bg-transparent text-[var(--text-light)]"
                    }`}
                  >
                    Tahun Ajaran
                  </button>
                </div>
                {/* Overall summary */}
                {(() => {
                  const total = { H: 0, S: 0, I: 0, A: 0, T: 0 };
                  // Hanya akumulasi dari siswa yang tampil (aktif), bukan dari
                  // record siswa yang sudah dinonaktifkan (siswa "hantu")
                  for (const s of students) {
                    const r = rekapAjaran[s.id];
                    if (!r) continue;
                    total.H += r.H || 0;
                    total.S += r.S || 0;
                    total.I += r.I || 0;
                    total.A += r.A || 0;
                    total.T += (r as Record<string, number>).T || 0;
                  }
                  return (
                    <div className="flex flex-wrap gap-x-[10px] gap-y-[6px] mb-3 text-[11px] font-semibold">
                      <span className="flex items-center gap-[5px]">
                        <span className="w-2 h-2 rounded-full" style={{ background: "var(--hadir)" }} /> Hadir <b>{total.H}</b>
                      </span>
                      <span className="flex items-center gap-[5px]">
                        <span className="w-2 h-2 rounded-full" style={{ background: "var(--sakit)" }} /> Sakit <b>{total.S}</b>
                      </span>
                      <span className="flex items-center gap-[5px]">
                        <span className="w-2 h-2 rounded-full" style={{ background: "var(--izin)" }} /> Izin <b>{total.I}</b>
                      </span>
                      <span className="flex items-center gap-[5px]">
                        <span className="w-2 h-2 rounded-full" style={{ background: "var(--alpha)" }} /> Alpha <b>{total.A}</b>
                      </span>
                      <span className="flex items-center gap-[5px]">
                        <span className="w-2 h-2 rounded-full" style={{ background: "var(--terlambat)" }} /> Terlambat <b>{total.T}</b>
                      </span>
                    </div>
                  );
                })()}

                {/* Per-student breakdown */}
                <div className="max-h-[200px] overflow-y-auto space-y-[3px]">
                  {students.map((s) => {
                    const r = rekapAjaran[s.id];
                    if (!r) return null;
                    const totalSiswa = totalHariAjaran;
                    const hadir = r.H || 0;
                    const alpha = r.A || 0;
                    return (
                      <div key={s.id} className="flex items-center gap-2 text-[0.68rem]">
                        <span className="flex-1 truncate">{s.nama}</span>
                        <span className="text-[var(--hadir)] font-semibold">{hadir}/{totalSiswa}</span>
                        {alpha > 0 && <span className="text-[var(--alpha)] font-semibold">A:{alpha}</span>}
                        <div className="w-16 h-[5px] rounded-full bg-[var(--border)] overflow-hidden flex-shrink-0">
                          <div className="h-full rounded-full bg-[var(--hadir)]" style={{ width: `${totalSiswa > 0 ? (hadir / totalSiswa) * 100 : 0}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {!isLibur && students.length > 0 && (
          <div className="bg-[var(--card-bg)] border border-[var(--border)] rounded-xl p-3 mb-3">
            {!tipSeen && (
              <div className="flex items-start gap-2 text-[0.7rem] text-[var(--text-light)] mb-2 pb-2 border-b border-[var(--border)]">
                <span className="flex-1">💡 <b className="text-[var(--text)]">Klik nama siswa</b> untuk mengubah status kehadirannya</span>
                <button onClick={dismissTip} aria-label="Tutup tips" className="bg-transparent border-none cursor-pointer text-[var(--text-light)] text-[1rem] leading-none px-1">×</button>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Info size={14} className="text-[var(--text-light)] flex-shrink-0" />
                <span className="text-[0.75rem] text-[var(--text)]">
                  {isAbsenMandiri ? "Absen Mandiri aktif di kelas ini, jadi hadir tidak terisi otomatis" : tampilIsiHadir ? <><b>{jumlahKosong} siswa</b> belum diisi</> : (
                    <>
                      Isi hadir otomatis untuk semua siswa
                      <span className="block text-[0.68rem] text-[var(--text-light)]">Berlaku juga di Pengaturan</span>
                    </>
                  )}
                </span>
              </div>
              {isAbsenMandiri ? (
                <button
                  onClick={matikanAbsenMandiri}
                  aria-label="Matikan Absen Mandiri"
                  className="flex-shrink-0 min-h-10 px-3 rounded-[10px] border border-[var(--border)] bg-transparent text-[var(--text)] text-[0.75rem] font-bold cursor-pointer"
                >
                  Matikan
                </button>
              ) : tampilIsiHadir ? (
                <button
                  onClick={() => isiHadirKosong()}
                  className="flex-shrink-0 min-h-10 px-4 rounded-[10px] border-none bg-[#0d7a8a] text-white text-[0.78rem] font-bold cursor-pointer"
                >
                  Isi Hadir
                </button>
              ) : (
                <button
                  role="switch"
                  aria-checked={autoHadirPref}
                  aria-label="Isi hadir otomatis"
                  onClick={toggleAutoHadir}
                  className={`relative w-10 h-[22px] rounded-full border-none cursor-pointer flex-shrink-0 transition-colors ${autoHadirPref ? "bg-[#0ea5a0]" : "bg-[var(--border)]"}`}
                >
                  <span className={`absolute top-[2px] w-[18px] h-[18px] rounded-full bg-white shadow transition-all ${autoHadirPref ? "left-[20px]" : "left-[2px]"}`} />
                </button>
              )}
            </div>
          </div>
        )}

        {isLibur || diLuarPeriode ? (
          <div className="text-center py-[40px]">
            <div className="text-[2.5rem] mb-2">📅</div>
            <div className="text-[0.95rem] font-bold text-[var(--text-light)]">
              {diLuarPeriode ? "Di Luar Periode Ajaran" : "Hari Libur"}
            </div>
            <div className="text-[0.75rem] text-[var(--text-light)] mt-1">
              {diLuarPeriode
                ? (isSebelumPeriode
                    ? `Periode ajaran dimulai ${activeAy?.tanggalMulai}`
                    : `Periode ajaran berakhir ${activeAy?.tanggalSelesai}`)
                : liburKalender
                  ? `Tidak ada presensi · ${liburKalender}`
                  : "Tidak ada presensi (hari libur / tidak aktif)"
              }
            </div>
          </div>
        ) : loading && students.length === 0 ? (
          <div className="text-center py-[30px] text-[var(--text-light)] text-[0.8rem]">
            <div className="inline-block w-8 h-8 border-[3px] border-[var(--border)] border-t-[#0ea5a0] rounded-full animate-spin mb-2" />
            <div>Memuat...</div>
          </div>
        ) : students.length === 0 ? (
          <div className="text-center py-[30px] text-[var(--text-light)] text-[0.8rem]">
            Belum ada siswa. Tambah siswa di menu Siswa.
          </div>
        ) : (
          <>
            <div className="flex justify-end gap-2 mb-3 empty:hidden">
              {students.length > 5 && (
                <div className="bg-[var(--card-bg)] border-[1.5px] border-[#0ea5a0]/40 rounded-xl flex-1 min-w-0 flex items-center gap-2 px-3 shadow-[0_0_0_3px_rgba(14,165,160,0.06)]">
                  <Search size={16} className="text-[#0ea5a0] flex-shrink-0" />
                  <input
                    type="text"
                    value={searchSiswa}
                    onChange={(e) => setSearchSiswa(e.target.value)}
                    placeholder={`Cari siswa (${students.length} siswa)...`}
                    className="flex-1 bg-transparent border-none outline-none py-[11px] text-[0.85rem] text-[var(--text)] font-[inherit] min-w-0"
                  />
                  {searchSiswa && (
                    <button
                      onClick={() => setSearchSiswa("")}
                      className="p-1 cursor-pointer bg-transparent border-none flex-shrink-0"
                      title="Hapus pencarian"
                    >
                      <X size={15} className="text-[var(--text-light)]" />
                    </button>
                  )}
                </div>
              )}
              {records.size > 0 && !kelasLocked && (
                <button
                  onClick={kosongkanAbsen}
                  aria-label="Kosongkan absen tanggal ini"
                  className="flex-shrink-0 min-h-11 px-3 flex items-center gap-[6px] rounded-xl border-[1.5px] border-[#dc2626]/50 bg-[var(--card-bg)] text-[#dc2626] dark:text-[#f87171] text-[0.78rem] font-bold cursor-pointer"
                >
                  <Trash2 size={16} /> Kosongkan
                </button>
              )}
            </div>
            {tampilSiswa.length === 0 ? (
              <div className="text-center py-[20px] text-[var(--text-light)] text-[0.78rem]">
                Tidak ada siswa yang cocok dengan "{searchSiswa}"
              </div>
            ) : (
              tampilSiswa.map((s, i) => (
                <StudentRow
                  key={s.id}
                  student={s}
                  index={i}
                  status={getStatus(s.id)}
                  catatan={getCatatan(s.id)}
                  onClick={() => { if (kelasLocked) { toast("Kelas ini terkunci di paket FREE"); return; } setSelectedStudent(s); }}
                />
              ))
            )}
          </>
        )}

        </div>

        {selectedStudent && (
          <StatusSheet
            onClose={() => setSelectedStudent(null)}
            onSelect={handleSelectStatus}
            studentName={selectedStudent.nama}
            initialCatatan={getCatatan(selectedStudent.id)}
          />
        )}
      </div>

      {showQrScanner && (
        <Suspense fallback={null}>
          <QrScanner
            onScan={handleQrScan}
            onClose={() => setShowQrScanner(false)}
            lastScanned={lastScanned}
            siswa={students.map((x) => ({ id: x.id, nama: x.nama }))}
            pickerMode={localStorage.getItem("bgy_qr_picker") === "1"}
          />
        </Suspense>
      )}
    </>
  );
}
