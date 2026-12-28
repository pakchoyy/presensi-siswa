import type { Student } from "@/types/entities";
import { timestamp, generateId } from "@/lib/utils";
import { rapikanWa } from "@/lib/wali-kelas";

export interface ImportResult {
  success: boolean;
  students: { nama: string; nisn?: string; jenisKelamin?: "L" | "P"; noWaOrtu?: string; kelas?: string }[];
  errors: string[];
  classes: string[];
}

export async function parseExcel(file: File): Promise<ImportResult> {
  const XLSX = await import("xlsx"); // dimuat saat dipakai saja
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target!.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array" });
        const sheetName = workbook.SheetNames[0];
        if (!sheetName) {
          resolve({ success: false, students: [], errors: ["File Excel kosong"], classes: [] });
          return;
        }
        const sheet = workbook.Sheets[sheetName];
        const grid: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
        const namaKeys = ["nama", "nama siswa", "nama lengkap", "name"];
        const kelasKeys = ["kelas", "class", "kode kelas"];
        const waKeys = ["no. wa orang tua", "no wa orang tua", "no. wa ortu", "no wa ortu", "wa orang tua", "wa ortu", "no. wa", "no wa"];
        const judul = (v: unknown) => String(v).toLowerCase().replace(/\s+/g, " ").trim();

        // Judul kolom tidak selalu di baris pertama: template diawali baris petunjuk.
        const barisJudul = Math.max(0, grid.slice(0, 10).findIndex((r) => r.some((v) => namaKeys.includes(judul(v)))));
        const kolom = (grid[barisJudul] || []).map(judul);
        const rows = grid
          .map((isi, i) => ({ baris: i + 1, isi }))
          .slice(barisJudul + 1)
          .filter(({ isi }) => isi.some((v) => String(v).trim()))
          .map(({ baris, isi }) => ({
            baris,
            row: Object.fromEntries(isi.map((v, k) => [kolom[k] || `kolom ${k}`, String(v)])) as Record<string, string>,
          }));

        if (rows.length === 0) {
          resolve({ success: false, students: [], errors: ["File Excel tidak memiliki data siswa"], classes: [] });
          return;
        }

        const errors: string[] = [];
        const students: ImportResult["students"] = [];

        for (const { baris, row } of rows) {
          const nama = namaKeys.reduce<string | undefined>((found, key) => {
            if (found) return found;
            const val = row[key];
            if (val && String(val).trim()) return String(val).trim();
            return undefined;
          }, undefined);

          if (!nama) {
            const altNama = Object.values(row).find((v) => String(v).trim()) || "";
            if (altNama) {
              students.push({ nama: String(altNama).trim() });
            } else {
              errors.push(`Baris ${baris} tidak memiliki nama siswa`);
            }
            continue;
          }

          const nisnKey = ["nisn", "nis", "no induk"].find((k) => k in row);
          const nisn = nisnKey ? String(row[nisnKey]).trim() : undefined;

          const jkKey = ["jenis kelamin", "jk", "gender", "l/p"].find((k) => k in row);
          let jenisKelamin: "L" | "P" | undefined = undefined;
          if (jkKey) {
            const jkVal = String(row[jkKey]).trim().toUpperCase();
            if (jkVal === "L" || jkVal === "LAKI-LAKI" || jkVal === "M" || jkVal === "MALE") {
              jenisKelamin = "L";
            } else if (jkVal === "P" || jkVal === "PEREMPUAN" || jkVal === "F" || jkVal === "FEMALE") {
              jenisKelamin = "P";
            }
          }

          const kelasKey = kelasKeys.find((k) => k in row);
          const kelas = kelasKey ? String(row[kelasKey]).trim() : undefined;

          // Add warning if kelas empty
          if (!kelas && nama) {
            errors.push(`⚠️ Peringatan baris ${baris}: Siswa "${nama}" tidak memiliki kelas (akan masuk ke kelas saat ini)`);
          }

          const waKey = waKeys.find((k) => k in row);
          const waMentah = waKey ? row[waKey].trim() : "";
          const noWaOrtu = rapikanWa(waMentah);
          if (waMentah && !noWaOrtu) {
            errors.push(`⚠️ Peringatan baris ${baris}: No. WA orang tua "${nama}" tidak valid, jadi dikosongkan`);
          }

          students.push({ nama, nisn: nisn || undefined, jenisKelamin, noWaOrtu, kelas });
        }

        const classes = [...new Set(students.map(s => s.kelas).filter(Boolean) as string[])];

        resolve({
          success: errors.length === 0,
          students,
          errors,
          classes,
        });
      } catch (err) {
        resolve({
          success: false,
          students: [],
          errors: ["File tidak dapat dibaca. Pastikan file Excel (.xlsx) valid."],
          classes: [],
        });
      }
    };
    reader.onerror = () => {
      resolve({ success: false, students: [], errors: ["Gagal membaca file"], classes: [] });
    };
    reader.readAsArrayBuffer(file);
  });
}

export async function generateTemplateBlob(): Promise<Blob> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["Petunjuk: Nama dan Kelas WAJIB diisi. Jenis Kelamin, NISN, dan No. WA Orang Tua opsional. Download, isi, lalu upload kembali."],
    ["Nama", "Kelas", "Jenis Kelamin", "NISN", "No. WA Orang Tua"],
    ["Ahmad Fauzi", "7A", "L", "", "081234567890"],
    ["Bunga Citra", "7A", "P", "", ""],
    ["Dewi Lestari", "7B", "P", "1234567890", ""],
  ]);
  ws["!cols"] = [{ wch: 25 }, { wch: 12 }, { wch: 15 }, { wch: 15 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, ws, "Daftar Siswa");
  const buffer = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  return new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export async function downloadTemplate() {
  const blob = await generateTemplateBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "template_daftar_siswa.xlsx";
  a.click();
  URL.revokeObjectURL(url);
}

export function siswaToImportResult(
  result: ImportResult,
  defaultKelasId: number,
  classrooms?: Array<{ id: number; nama: string }>
): Student[] {
  const now = timestamp();
  return result.students.map((s, i) => {
    // Try to find matching classroom by name
    let kelasId = defaultKelasId;
    
    if (s.kelas && classrooms) {
      const matchedClass = classrooms.find(
        c => c.nama.toLowerCase().trim() === s.kelas!.toLowerCase().trim()
      );
      if (matchedClass) {
        kelasId = matchedClass.id;
      }
    }
    
    return {
      id: generateId() + i,
      kelasId,
      nama: s.nama,
      nisn: s.nisn || undefined,
      jenisKelamin: s.jenisKelamin,
      noWaOrtu: s.noWaOrtu,
      urutan: i + 1,
      statusAktif: true,
      dibuatPada: now,
      diubahPada: now,
    };
  });
}
