import { attendanceRepo, buildDefaultRecords } from "@/repositories/dexie/attendance.repo";
import { studentRepo } from "@/repositories/dexie/student.repo";
import { db } from "@/repositories/dexie/db";
import type { AttendanceSession, AttendanceRecord } from "@/types/entities";
import { AttendanceStatus, CalendarEntryType } from "@/types/enums";
import { timestamp, todayStr, sessionIdFrom, recordIdFrom } from "@/lib/utils";

export const attendanceService = {
  async bukaSesiPresensi(
    kelasId: number,
    tanggal: string
  ): Promise<{ session: AttendanceSession; records: AttendanceRecord[] }> {
    if (!kelasId || !tanggal) {
      throw new Error('Invalid parameters for bukaSesiPresensi');
    }
    // getSession otomatis menggabungkan sesi duplikat untuk kelas+tanggal ini
    let session = await attendanceRepo.getSession(kelasId, tanggal);

    if (!session) {
      const now = timestamp();
      // Id deterministik dari kelas+tanggal → semua perangkat menghasilkan id
      // yang sama, sehingga dua perangkat tidak membuat dua sesi berbeda.
      session = {
        id: sessionIdFrom(kelasId, tanggal),
        kelasId,
        tanggal,
        dibuatPada: now,
        diubahPada: now,
      };
      // Tanggal yang belum tiba cuma dilihat: jangan simpan apa pun sampai guru mengisi (lihat pastikanSesi).
      // Kalau sesinya sudah tersimpan kosong, hari itu tidak akan terisi otomatis saat tiba.
      if (tanggal > todayStr()) return { session, records: [] };
      await attendanceRepo.createSession(session);

      const autoHadirGlobal = localStorage.getItem("bgy_auto_hadir") !== "0";
      // untuk kelas mandiri jangan auto-Hadir biar siswa absen sendiri
      let isMandiri = false;
      try {
        const cls = await db.classrooms.get(kelasId);
        isMandiri = !!cls?.allowSiswaAbsenMandiri;
      } catch {}
      const autoHadir = autoHadirGlobal && !isMandiri;
      if (autoHadir) {
        const students = await studentRepo.getByClass(kelasId);
        const records = buildDefaultRecords(
          session.id,
          students.map((s) => s.id)
        );
        await attendanceRepo.bulkSaveRecords(records);
        return { session, records };
      }
      return { session, records: [] };
    }

    // Validate session.id before using it in queries
    if (!session.id) {
      throw new Error('Invalid session ID');
    }
    
    const records = await attendanceRepo.getRecords(session.id);
    return { session, records };
  },

  /** Simpan sesi kelas+tanggal ini kalau belum ada. Panggil sebelum menyimpan status. */
  async pastikanSesi(kelasId: number, tanggal: string): Promise<void> {
    if (await attendanceRepo.getSession(kelasId, tanggal)) return;
    const now = timestamp();
    await attendanceRepo.createSession({ id: sessionIdFrom(kelasId, tanggal), kelasId, tanggal, dibuatPada: now, diubahPada: now });
  },

  /** Kosongkan absen satu hari. Tanggal yang belum tiba dihapus sesinya, jadi berjalan normal saat harinya tiba. */
  async kosongkanSesi(sesiId: number, tanggal: string): Promise<void> {
    await attendanceRepo.kosongkanSesi(sesiId, tanggal > todayStr());
  },

  /** Simpan Hadir untuk siswa yang belum punya status di sesi ini. Status yang sudah ada tidak disentuh. */
  async isiHadirKosong(sesiId: number, siswaIds: number[]): Promise<number> {
    const terisi = new Set((await attendanceRepo.getRecords(sesiId)).map((r) => r.siswaId));
    const kosong = siswaIds.filter((id) => !terisi.has(id));
    if (kosong.length) {
      await attendanceRepo.bulkSaveRecords(buildDefaultRecords(sesiId, kosong));
      await attendanceRepo.updateSessionTimestamp(sesiId);
    }
    return kosong.length;
  },

  async ubahStatus(
    sesiId: number,
    siswaId: number,
    statusBaru: AttendanceStatus,
    catatan?: string
  ): Promise<AttendanceRecord> {
    // Validate parameters before using in Dexie queries
    if (!sesiId || !siswaId) {
      throw new Error('Invalid sesiId or siswaId for ubahStatus');
    }
    
    const existing = await attendanceRepo.getRecordBySiswa(sesiId, siswaId);
    const now = timestamp();

    let record: AttendanceRecord;
    if (existing) {
      record = { ...existing, status: statusBaru, catatan: catatan || undefined, diubahPada: now };
    } else {
      record = {
        // Id deterministik → peranti lain yang mengubah siswa yang sama di sesi
        // yang sama menghasilkan id yang sama (bukan record ganda).
        id: recordIdFrom(sesiId, siswaId),
        sesiId,
        siswaId,
        status: statusBaru,
        catatan: catatan || undefined,
        diubahPada: now,
      };
    }
    await attendanceRepo.saveRecord(record);
    await attendanceRepo.updateSessionTimestamp(sesiId);
    return record;
  },

  /** Rekap per siswa dan jumlah hari sekolah pada rentang tanggal (hari libur dan hari tanpa satu pun status tidak dihitung). */
  async hitungRekap(
    kelasId: number,
    startDate: string,
    endDate: string
  ): Promise<{ rekap: Record<number, Record<string, number>>; totalHari: number }> {
    const [sessions, libur] = await Promise.all([
      attendanceRepo.getSessionsInRange(kelasId, startDate, endDate),
      db.calendarEntries
        .where("tanggal")
        .between(startDate, endDate, true, true)
        .filter((e) => e.jenis === CalendarEntryType.HARI_LIBUR)
        .toArray(),
    ]);
    const tanggalLibur = new Set(libur.map((e) => e.tanggal));
    const efektif = sessions.filter((s) => !tanggalLibur.has(s.tanggal));
    const records = await db.attendanceRecords.where("sesiId").anyOf(efektif.map((s) => s.id)).toArray();

    const rekap: Record<number, Record<string, number>> = {};
    for (const r of records) {
      rekap[r.siswaId] ??= { H: 0, S: 0, I: 0, A: 0, T: 0 };
      rekap[r.siswaId][r.status]++;
    }
    return { rekap, totalHari: new Set(records.map((r) => r.sesiId)).size };
  },
};
