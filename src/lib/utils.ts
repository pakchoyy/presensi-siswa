import { Semester } from "@/types/enums";
/** YYYY-MM-DD menurut jam perangkat. Jangan pakai toISOString: itu UTC, jadi sebelum 07.00 WIB masih tanggal kemarin. */
function tanggalLokal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayStr(): string {
  return tanggalLokal(new Date());
}

/** Juli–Desember = Ganjil, Januari–Juni = Genap. Selalu dari tanggal, jadi berganti sendiri. */
export function semesterDari(tanggal: string): Semester {
  return Number(tanggal.slice(5, 7)) >= 7 ? Semester.GANJIL : Semester.GENAP;
}

/** Tahun awal ajaran yang memuat tanggal ini: 2026-10-01 dan 2027-02-01 sama-sama 2026. */
export function tahunAwalAjaran(tanggal: string): number {
  const tahun = Number(tanggal.slice(0, 4));
  return semesterDari(tanggal) === Semester.GANJIL ? tahun : tahun - 1;
}

export function formatTanggalPendek(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" });
}

export function formatTanggalPanjang(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function inisial(nama: string): string {
  return nama
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function timestamp(): number {
  return Date.now();
}

let idTerakhir = 0;

/** Id unik dan selalu naik. Jarak minimal 1000 antar-id, jadi pemanggil dalam loop boleh menambah indeks (+ i). */
export function generateId(): number {
  idTerakhir = Math.max(idTerakhir + 1000, Date.now() * 1000 + Math.floor(Math.random() * 1000));
  return idTerakhir;
}

// Hash 64-bit ke integer 53-bit yang aman (cyrb53 adaptation).
// Dipakai untuk id deterministik supaya peranti yg sama menghasilkan id sama
// (mencegah sesi/record ganda saat 2 perangkat membuka pada waktu bersamaan).
function hashString(value: string): number {
  let h1 = 0xdeadbeef ^ 0;
  let h2 = 0x41c6ce57 ^ 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export function sessionIdFrom(kelasId: number, tanggal: string): number {
  return hashString(`session:${kelasId}:${tanggal}`);
}

export function recordIdFrom(sesiId: number, siswaId: number): number {
  return hashString(`record:${sesiId}:${siswaId}`);
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + days);
  return tanggalLokal(d);
}

export function getActiveDays(teacher?: { hariAktifMode?: string; hariAktifCustom?: string }): number[] {
  const stored = localStorage.getItem("bgy_hari_aktif");
  const custom = localStorage.getItem("bgy_hari_aktif_custom");
  const mode = teacher?.hariAktifMode || stored || "Senin-Sabtu";
  const customDays = teacher?.hariAktifCustom || custom;

  if (mode === "Senin-Jumat") return [1, 2, 3, 4, 5];
  if (mode === "Senin-Sabtu") return [1, 2, 3, 4, 5, 6];
  if (customDays) return customDays.split(",").map(Number).filter((n) => n >= 0 && n <= 6);
  return [1, 2, 3, 4, 5, 6];
}

export function isDayActive(day: number, teacher?: { hariAktifMode?: string; hariAktifCustom?: string }): boolean {
  return getActiveDays(teacher).includes(day);
}

/** Contoh: "baru saja", "5 menit lalu", "2 hari lalu". */
export function formatRelativeTime(ts: number): string {
  if (!ts) return "belum pernah";
  const menit = Math.floor((Date.now() - ts) / 60000);
  if (menit < 1) return "baru saja";
  if (menit < 60) return `${menit} menit lalu`;
  const jam = Math.floor(menit / 60);
  return jam < 24 ? `${jam} jam lalu` : `${Math.floor(jam / 24)} hari lalu`;
}

export function formatKelasLabel(namaKelas: string): string {
  if (namaKelas.toLowerCase().startsWith("kelas")) {
    return namaKelas;
  }
  
  const romawiMap: Record<string, string> = {
    "7": "VII", "8": "VIII", "9": "IX",
    "10": "X", "11": "XI", "12": "XII"
  };
  
  const trimmed = namaKelas.trim();
  
  if (/^\d+$/.test(trimmed)) {
    const num = parseInt(trimmed);
    if (num >= 1 && num <= 6) {
      return `Kelas ${num}`;
    } else if (romawiMap[trimmed]) {
      return `Kelas ${romawiMap[trimmed]}`;
    }
  }
  
  if (/^(VII|VIII|IX|X|XI|XII)$/i.test(trimmed)) {
    return `Kelas ${trimmed.toUpperCase()}`;
  }
  
  return `Kelas ${namaKelas}`;
}
