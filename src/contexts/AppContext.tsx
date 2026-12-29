import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from "react";
import type { School, Teacher, Classroom } from "@/types/entities";
import { PageName } from "@/types/enums";
import { schoolRepo } from "@/repositories/dexie/school.repo";
import { teacherRepo } from "@/repositories/dexie/teacher.repo";
import { classroomRepo } from "@/repositories/dexie/classroom.repo";
import { setupService } from "@/services/setup.service";
import { licenseService } from "@/services/license.service";
import { Tier } from "@/types/enums";
import { todayStr } from "@/lib/utils";
import { tutupLayarPembuka } from "@/lib/layar-pembuka";
import { effectiveTier } from "@/lib/features";

interface AppState {
  setupSelesai: boolean;
  school: School | null;
  teacher: Teacher | null;
  classrooms: Classroom[];
  activeClassroom: Classroom | null;
  activePage: PageName;
  tanggalAktif: string;
  darkMode: boolean;
  loading: boolean;
}

interface AppContextType extends AppState {
  setActivePage: (page: PageName) => void;
  setTanggalAktif: (tgl: string) => void;
  setActiveClassroom: (cls: Classroom | null) => void;
  toggleDarkMode: () => void;
  refreshClassrooms: () => Promise<void>;
  refreshTeacher: () => Promise<void>;
  /** Tier untuk fitur (PRO selama masa coba). */
  tier: Tier;
  /** Tier asli dari lisensi — untuk cloud & tampilan lisensi. */
  realTier: Tier;
}

const AppContext = createContext<AppContextType | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>({
    setupSelesai: false,
    school: null,
    teacher: null,
    classrooms: [],
    activeClassroom: null,
    activePage: PageName.PRESENSI,
    tanggalAktif: todayStr(),
    darkMode: localStorage.getItem("bgy_presensi_dark") === "1",
    loading: true,
  });

  useEffect(() => {
    async function init() {
      const sudah = await setupService.sudahSetup();
      if (sudah) {
        await setupService.pulihkanLiburBawaan().catch((e) => console.error("Pulihkan libur gagal:", e));
        await setupService.betulkanMaulid2026().catch((e) => console.error("Betulkan Maulid 2026 gagal:", e));
        await setupService.lengkapiLibur2027().catch((e) => console.error("Lengkapi libur 2027 gagal:", e));
        const [school, teacher, classrooms] = await Promise.all([
          schoolRepo.get(),
          teacherRepo.get(),
          classroomRepo.getAll(),
        ]);
        setState((prev) => ({
          ...prev,
          setupSelesai: true,
          school: school || null,
          teacher: teacher || null,
          classrooms,
          activeClassroom: classrooms[0] || null,
          loading: false,
        }));

      } else {
        setState((prev) => ({ ...prev, loading: false }));
      }
    }
    init();
  }, []);

  useEffect(() => {
    if (state.darkMode) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    localStorage.setItem("bgy_presensi_dark", state.darkMode ? "1" : "0");
  }, [state.darkMode]);

  useEffect(() => {
    if (!state.loading) tutupLayarPembuka();
  }, [state.loading]);

  // Aplikasi dibiarkan terbuka lewat tengah malam: pindah ke hari baru,
  // kecuali guru memang sedang membuka tanggal lain.
  useEffect(() => {
    let hariIni = todayStr();
    const cekHari = () => {
      const kemarin = hariIni;
      hariIni = todayStr();
      if (hariIni === kemarin) return;
      const hariBaru = hariIni;
      setState((prev) => (prev.tanggalAktif === kemarin ? { ...prev, tanggalAktif: hariBaru } : prev));
    };
    const timer = setInterval(cekHari, 60_000);
    document.addEventListener("visibilitychange", cekHari);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", cekHari);
    };
  }, []);

  const setActivePage = useCallback((page: PageName) => {
    setState((prev) => ({ ...prev, activePage: page }));
  }, []);

  const setTanggalAktif = useCallback((tgl: string) => {
    setState((prev) => ({ ...prev, tanggalAktif: tgl }));
  }, []);

  const setActiveClassroom = useCallback((cls: Classroom | null) => {
    setState((prev) => ({ ...prev, activeClassroom: cls }));
  }, []);

  const toggleDarkMode = useCallback(() => {
    setState((prev) => ({ ...prev, darkMode: !prev.darkMode }));
  }, []);

  const refreshClassrooms = useCallback(async () => {
    const classrooms = await classroomRepo.getAll();
    const [t, sch] = await Promise.all([teacherRepo.get(), schoolRepo.get()]);
    setState((prev) => ({
      ...prev,
      school: sch || prev.school,
      classrooms,
      activeClassroom: prev.activeClassroom
        ? classrooms.find((c) => c.id === prev.activeClassroom!.id) || classrooms[0] || null
        : classrooms[0] || null,
      setupSelesai: true,
      teacher: t || prev.teacher,
    }));
  }, []);

  const refreshTeacher = useCallback(async () => {
    const teacher = await teacherRepo.get();
    if (teacher) {
      await licenseService.checkExpiry(teacher.id);
    }
    const updated = await teacherRepo.get();
    setState((prev) => ({ ...prev, teacher: updated || null }));
  }, []);

  return (
    <AppContext.Provider
      value={{
        ...state,
        tier: effectiveTier((state.teacher?.tier as Tier) || Tier.FREE),
        realTier: ((state.teacher?.tier as Tier) || Tier.FREE),
        setActivePage,
        setTanggalAktif,
        setActiveClassroom,
        toggleDarkMode,
        refreshClassrooms,
        refreshTeacher,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
