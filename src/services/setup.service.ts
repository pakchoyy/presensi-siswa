import { supabase } from "@/lib/supabase";
import { licenseService } from "@/services/license.service";
import { schoolRepo } from "@/repositories/dexie/school.repo";
import { teacherRepo } from "@/repositories/dexie/teacher.repo";
import { academicYearRepo } from "@/repositories/dexie/academic-year.repo";
import { classroomRepo } from "@/repositories/dexie/classroom.repo";
import { studentRepo } from "@/repositories/dexie/student.repo";
import { db } from "@/repositories/dexie/db";
import { tombstoneRepo } from "@/repositories/dexie/tombstone.repo";
import { generateDefaultCalendar } from "@/data/kalender-akademik";
import { Tier, Jenjang, CalendarEntryType, CalendarSource } from "@/types/enums";
import type { School, Teacher, AcademicYear, Classroom, Student } from "@/types/entities";
import { timestamp, generateId, semesterDari, todayStr } from "@/lib/utils";

const ADMIN_EMAILS = ["pulsachoy@gmail.com", "choiruddin2410@gmail.com"];

export type SetupSiswa = Pick<Student, "nama" | "nisn" | "jenisKelamin" | "noWaOrtu">;

export interface SetupData {
  sekolah: string;
  jenjang: Jenjang;
  namaGuru: string;
  email: string;
  tahunAjaran: string;
  namaKelas: string;
  siswa: SetupSiswa[];
}

export const setupService = {
  async sudahSetup(): Promise<boolean> {
    const count = await db.teachers.count();
    return count > 0;
  },

  async executeSetup(data: SetupData): Promise<void> {
    const now = timestamp();
    const normalizedEmail = data.email.toLowerCase().trim();

    let defaultTier = Tier.FREE;

    if (ADMIN_EMAILS.includes(normalizedEmail)) {
      defaultTier = Tier.PRO;
    } else {
      try {
        const lic = await licenseService.lookupByEmail(normalizedEmail);
        const masihAktif = lic.found && (!lic.tanggalBerakhir || lic.tanggalBerakhir > Date.now());

        if (masihAktif) {
          defaultTier = lic.tier === Tier.PLUS ? Tier.PLUS : Tier.PRO;
        }
      } catch {
        // Offline — default to FREE
      }
    }

    const school: School = {
      id: generateId(),
      nama: data.sekolah,
      jenjang: data.jenjang,
      dibuatPada: now,
      diubahPada: now,
    };
    await schoolRepo.save(school);

    const teacher: Teacher = {
      id: generateId(),
      nama: data.namaGuru,
      email: data.email,
      sekolahId: school.id,
      tier: defaultTier,
      dibuatPada: now,
      diubahPada: now,
    };
    await teacherRepo.save(teacher);

    const [startStr] = data.tahunAjaran.split("/");
    const startYear = parseInt(startStr);
    const academicYear: AcademicYear = {
      id: generateId(),
      label: data.tahunAjaran,
      tanggalMulai: `${startYear}-07-01`,
      tanggalSelesai: `${startYear + 1}-06-30`,
      semesterAktif: semesterDari(todayStr()),
      guruId: teacher.id,
    };
    await academicYearRepo.save(academicYear);

    const classroom: Classroom = {
      id: generateId(),
      nama: data.namaKelas,
      tahunAjaranId: academicYear.id,
      guruId: teacher.id,
      statusAktif: true,
      dibuatPada: now,
      diubahPada: now,
    };
    await classroomRepo.save(classroom);

    if (data.siswa.length > 0) {
      const students: Student[] = data.siswa.map((s, i) => ({
        id: generateId() + i,
        kelasId: classroom.id,
        nama: s.nama,
        nisn: s.nisn,
        jenisKelamin: s.jenisKelamin,
        noWaOrtu: s.noWaOrtu,
        urutan: i + 1,
        statusAktif: true,
        dibuatPada: now,
        diubahPada: now,
      }));
      await studentRepo.bulkSave(students);
    }

    const calendarEntries = generateDefaultCalendar(academicYear.id, data.tahunAjaran);
    await db.calendarEntries.bulkPut(calendarEntries);
  },

  /** Setup 27 Des 2026 sempat menyimpan 1 dari 15 libur bawaan karena id kembar. Lengkapi lagi. */
  async pulihkanLiburBawaan(): Promise<void> {
    const rusak = await db.calendarEntries.filter((e) => !Number.isSafeInteger(e.id)).toArray();
    for (const e of rusak) {
      const ta = await db.academicYears.get(e.tahunAjaranId);
      if (!ta) continue;
      await db.calendarEntries.bulkPut(generateDefaultCalendar(ta.id, ta.label));
      await db.calendarEntries.delete(e.id);
      await tombstoneRepo.add("calendarEntries", e.id);
    }
  },

  /** Maulid 2026 bawaan dulu tertulis 6 September; resminya 25 Agustus (SKB 3 Menteri). */
  async betulkanMaulid2026(): Promise<void> {
    await db.calendarEntries
      .where("tanggal").equals("2026-09-06")
      .filter((e) => e.sumber === CalendarSource.BAWAAN)
      .modify({ tanggal: "2026-08-25", diubahPada: timestamp() });
  },

  /** Pengguna lama baru punya 1 Januari 2027. Tambahkan libur 2027 yang tanggalnya belum ditandai libur. */
  async lengkapiLibur2027(): Promise<void> {
    const ta = await academicYearRepo.getActive();
    if (!ta) return;
    const ada = await db.calendarEntries
      .where("tanggal").between("2027-01-01", "2027-12-31", true, true)
      .filter((e) => e.jenis === CalendarEntryType.HARI_LIBUR)
      .toArray();
    const tanggalAda = new Set(ada.map((e) => e.tanggal));
    const kurang = generateDefaultCalendar(ta.id, ta.label).filter((e) => e.tanggal >= "2027" && !tanggalAda.has(e.tanggal));
    // diubahPada diisi supaya ikut terkirim ke cloud dan HP lain.
    if (kurang.length) await db.calendarEntries.bulkPut(kurang.map((e) => ({ ...e, diubahPada: timestamp() })));
  },
};
