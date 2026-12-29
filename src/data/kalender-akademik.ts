import { CalendarEntryType, CalendarSource } from "@/types/enums";
import type { AcademicCalendarEntry } from "@/types/entities";

export function generateDefaultCalendar(
  tahunAjaranId: number,
  tahunAjaranLabel: string
): AcademicCalendarEntry[] {
  const [startYear] = tahunAjaranLabel.split("/").map(Number);
  const entries: AcademicCalendarEntry[] = [];
  let idCounter = 1;

  const addLibur = (label: string, date: string) => {
    entries.push({
      // Tambah, bukan kali: id tahun ajaran sudah 16 digit, dikali lagi melewati batas angka aman dan id jadi kembar.
      id: tahunAjaranId + idCounter++,
      tahunAjaranId,
      tanggal: date,
      jenis: CalendarEntryType.HARI_LIBUR,
      keterangan: label,
      sumber: CalendarSource.BAWAAN,
    });
  };

  // Hari libur nasional Indonesia 2026
  addLibur("Tahun Baru 2026", "2026-01-01");
  addLibur("Isra Mi'raj Nabi Muhammad SAW", "2026-01-16");
  addLibur("Tahun Baru Imlek 2577", "2026-02-17");
  addLibur("Hari Raya Nyepi", "2026-03-19");
  addLibur("Wafat Isa Al Masih", "2026-04-03");
  addLibur("Hari Buruh Internasional", "2026-05-01");
  addLibur("Kenaikan Isa Al Masih", "2026-05-14");
  addLibur("Hari Raya Waisak 2570", "2026-05-31");
  addLibur("Hari Lahir Pancasila", "2026-06-01");
  addLibur("Idul Adha 1447 H", "2026-06-08");
  addLibur("Tahun Baru Islam 1448 H", "2026-06-27");
  addLibur("Hari Kemerdekaan RI", "2026-08-17");
  addLibur("Maulid Nabi Muhammad SAW", "2026-09-06");
  addLibur("Hari Raya Natal", "2026-12-25");

  // Hari libur 2027 sesuai SKB 3 Menteri (Agama 1205, Ketenagakerjaan 3, PANRB 2 Tahun 2026), tanpa cuti bersama.
  // Id ikut urutan: tambah libur baru selalu di akhir.
  addLibur("Tahun Baru 2027", "2027-01-01");
  addLibur("Isra Mi'raj Nabi Muhammad SAW", "2027-01-05");
  addLibur("Tahun Baru Imlek 2578", "2027-02-06");
  addLibur("Hari Raya Nyepi", "2027-03-08");
  addLibur("Idul Fitri 1448 H", "2027-03-10");
  addLibur("Idul Fitri 1448 H", "2027-03-11");
  addLibur("Wafat Yesus Kristus", "2027-03-26");
  addLibur("Kebangkitan Yesus Kristus (Paskah)", "2027-03-28");
  addLibur("Hari Buruh Internasional", "2027-05-01");
  addLibur("Kenaikan Yesus Kristus", "2027-05-06");
  addLibur("Idul Adha 1448 H", "2027-05-17");
  addLibur("Hari Raya Waisak 2571", "2027-05-20");
  addLibur("Hari Lahir Pancasila", "2027-06-01");
  addLibur("Tahun Baru Islam 1449 H", "2027-06-06");
  addLibur("Maulid Nabi Muhammad SAW", "2027-08-15");
  addLibur("Hari Kemerdekaan RI", "2027-08-17");
  addLibur("Hari Raya Natal", "2027-12-25");
  addLibur("Isra Mi'raj Nabi Muhammad SAW", "2027-12-26");

  return entries;
}
