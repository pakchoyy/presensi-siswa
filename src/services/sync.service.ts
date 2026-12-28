import { db } from "@/repositories/dexie/db";
import { supabase } from "@/lib/supabase";
import { getDeviceId } from "@/lib/device";

export type SyncStatus = "tersinkron" | "menyinkronkan" | "menunggu" | "error";

const LAST_SYNC_KEY = "presensi_last_sync";
const SYNC_LOG_KEY = "presensi_sync_log";

export interface SyncLogEntry {
  at: number;
  action: string;
  ok: boolean;
  uploaded?: number;
  downloaded?: number;
  error?: string;
  detail?: Record<string, number>;
}

export function saveSyncLog(entry: SyncLogEntry) {
  try {
    localStorage.setItem(SYNC_LOG_KEY, JSON.stringify(entry));
    window.dispatchEvent(new Event("sync-log-updated"));
  } catch {}
}

export function getSyncLog(): SyncLogEntry | null {
  try {
    const raw = localStorage.getItem(SYNC_LOG_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const SYNC_TABLES = [
  "schools",
  "teachers",
  "academicYears",
  "classrooms",
  "students",
  "attendanceSessions",
  "attendanceRecords",
  "calendarEntries",
] as const;

// Tabel yang TIDAK boleh dihapus/overwrite saat force sync
// karena berisi data auth & lisensi (tier PRO) yang hidupnya di lokal
const PROTECTED_TABLES = new Set(["schools", "teachers"]);

const CLOUD_TABLE_MAP: Record<string, string> = {
  schools: "cloud_schools",
  teachers: "cloud_teachers",
  academicYears: "cloud_academic_years",
  classrooms: "cloud_classrooms",
  students: "cloud_students",
  attendanceSessions: "cloud_attendance_sessions",
  attendanceRecords: "cloud_attendance_records",
  calendarEntries: "cloud_calendar_entries",
};

let _userIdCache: { email: string; id: string } | null = null;

function getLastSyncTimestamp(): number {
  const stored = localStorage.getItem(LAST_SYNC_KEY);
  return stored ? parseInt(stored) : 0;
}

function saveLastSyncTimestamp(ts: number) {
  localStorage.setItem(LAST_SYNC_KEY, ts.toString());
}

// PostgREST memotong hasil di 1000 baris; ambil per halaman sampai habis.
const PAGE = 1000;
async function selectAll(build: () => any): Promise<{ data: any[]; error: { message: string } | null }> {
  const all: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().order("id").range(from, from + PAGE - 1);
    if (error) return { data: all, error };
    all.push(...(data || []));
    if (!data || data.length < PAGE) return { data: all, error: null };
  }
}

async function getUserIdByEmail(email: string): Promise<string | null> {
  if (_userIdCache && _userIdCache.email === email.toLowerCase().trim()) {
    return _userIdCache.id;
  }
  // Butuh sesi login (kode OTP) untuk email ini; RLS hanya mengizinkan profile milik sendiri.
  const { data: sess } = await supabase.auth.getSession();
  const authUser = sess.session?.user;
  if (!authUser || authUser.email?.toLowerCase() !== email.toLowerCase().trim()) return null;
  const { data } = await supabase
    .from("profiles")
    .select("id")
    .eq("auth_id", authUser.id)
    .maybeSingle();
  if (data?.id) {
    _userIdCache = { email: email.toLowerCase().trim(), id: data.id };
  }
  return data?.id || null;
}

// Cek apakah baris data masih ada di cloud. Dipakai untuk tombstones:
// kalau data ternyata masih ada (di-create ulang setelah tombstones tercatat),
// tombstone dianggap basi dan TIDAK boleh menghapus data lokal.
async function cloudDataExists(cloudTable: string, userId: string, localId: number): Promise<boolean> {
  try {
    const { count } = await supabase
      .from(cloudTable)
      .select("*", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("local_id", localId);
    return (count || 0) > 0;
  } catch {
    return true; // gagal cek → jangan hapus data (lebih aman)
  }
}

// Tarik ulang 10 menit ke belakang: cap waktu ditulis jam HP pengunggah, jadi selisih jam
// atau sinkron yang tumpang tindih tidak membuat baris terlewat. Baris yang sama dilewati lewat diubah_pada.
const PULL_OVERLAP_MS = 10 * 60_000;

async function getLocalChanges(since: number): Promise<Record<string, any[]>> {
  const changes: Record<string, any[]> = {};
  for (const table of SYNC_TABLES) {
    try {
      const records = await db.table(table).toArray();
      const filtered = records.filter((r: any) => {
        const modifiedAt = r.diubahPada || r.dibuatPada || 0;
        return modifiedAt > since;
      });
      if (filtered.length > 0) changes[table] = filtered;
    } catch {
      changes[table] = [];
    }
  }
  return changes;
}

/** Beri tahu halaman bahwa data lokal berubah dari cloud (bukan perubahan pengguna, jadi tidak perlu diunggah balik). */
export function kabariDataCloud(tables: string[]) {
  window.dispatchEvent(new CustomEvent("data-changed", { detail: { dariCloud: true, tables } }));
}

// Id dikirim lewat URL (.in), jadi dipecah supaya permintaan tidak terlalu panjang.
const BATCH = 300;

/**
 * Unggah baris satu tabel. Baris yang di cloud lebih baru dilewati.
 * Gagal membaca/menulis = berhenti dengan error, supaya data cloud yang lebih baru tidak tertimpa.
 */
async function unggahTabel(userId: string, table: string, rows: any[], now: number): Promise<number> {
  const cloudTable = CLOUD_TABLE_MAP[table];
  let terkirim = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const bagian = rows.slice(i, i + BATCH);
    const { data, error } = await supabase
      .from(cloudTable)
      .select("local_id, version, diubah_pada")
      .eq("user_id", userId)
      .in("local_id", bagian.map((r) => r.id));
    if (error) throw new Error(`cek ${cloudTable}: ${error.message}`);

    const diCloud = new Map((data || []).map((r: any) => [r.local_id, r]));
    const kirim = bagian.flatMap((row) => {
      const ada = diCloud.get(row.id);
      if (ada && (row.diubahPada || row.dibuatPada || 0) < (ada.diubah_pada || 0)) return [];
      return [{ ...buildCloudRow(table, row, now), version: (ada?.version || 0) + 1, user_id: userId, local_id: row.id }];
    });
    if (kirim.length === 0) continue;
    const { error: upErr } = await supabase.from(cloudTable).upsert(kirim, { onConflict: "user_id,local_id" });
    if (upErr) throw new Error(`unggah ${cloudTable}: ${upErr.message}`);
    terkirim += kirim.length;
  }
  return terkirim;
}

/** Tarik satu tabel ke database lokal. `timpaSama`: baris dengan cap waktu sama ikut ditulis ulang. */
async function tarikTabel(userId: string, table: string, opsi: { sejak?: number; timpaSama?: boolean }): Promise<number> {
  const cloudTable = CLOUD_TABLE_MAP[table];
  const { data, error } = await selectAll(() => {
    const q = supabase.from(cloudTable).select("*").eq("user_id", userId);
    return opsi.sejak === undefined ? q : q.gt("last_synced_at", opsi.sejak);
  });
  if (error) throw new Error(`tarik ${cloudTable}: ${error.message}`);
  const cloudRows = data.filter((r) => typeof r.local_id === "number" && r.local_id);
  if (cloudRows.length === 0) return 0;

  // Transaksi per tabel (bukan satu transaksi besar) untuk hindari "commit too large".
  return db.transaction("rw", db.table(table), async () => {
    const lokal = await db.table(table).bulkGet(cloudRows.map((r) => r.local_id));
    const tulis = cloudRows.filter((r, i) => {
      if (!lokal[i]) return true;
      const selisih = (r.diubah_pada || 0) - (lokal[i].diubahPada || 0);
      return opsi.timpaSama ? selisih >= 0 : selisih > 0;
    });
    await db.table(table).bulkPut(tulis.map(convertCloudToLocal));
    return tulis.length;
  });
}

/** Hapus data lokal yang sudah dihapus di perangkat lain. */
async function tarikTombstone(userId: string, sejak?: number): Promise<string[]> {
  const { data, error } = await selectAll(() => {
    const q = supabase.from("cloud_tombstones").select("id, entity_type, local_id, deleted_at").eq("user_id", userId);
    return sejak === undefined ? q : q.gt("deleted_at", sejak);
  });
  if (error) throw new Error(`tarik tombstone: ${error.message}`);
  const berubah = new Set<string>();
  for (const tomb of data) {
    if (!tomb.local_id || typeof tomb.local_id !== "number") continue;
    // Data guru & sekolah: tombstone-nya jangan pernah menghapus data lokal
    // (tanpa ini, data guru di HP terhapus dan aplikasi kembali ke wizard setiap dibuka).
    if (PROTECTED_TABLES.has(tomb.entity_type)) continue;
    const cloudTable = CLOUD_TABLE_MAP[tomb.entity_type];
    if (!cloudTable) continue;
    // Tombstone basi: data dibuat ulang setelah dihapus (mis. re-import siswa yang sama).
    if (await cloudDataExists(cloudTable, userId, tomb.local_id)) {
      await supabase.from("cloud_tombstones").delete().eq("id", tomb.id);
      continue;
    }
    if (!(await db.table(tomb.entity_type).get(tomb.local_id))) continue;
    await db.table(tomb.entity_type).delete(tomb.local_id);
    berubah.add(tomb.entity_type);
  }
  return [...berubah];
}

/** Perangkat yang sudah dikeluarkan (batas perangkat) berhenti sinkron; data lokal tetap aman. */
async function masihTerdaftar(userId: string): Promise<boolean> {
  // shortcut: dicek di klien, cukup untuk pengguna biasa; kunci di RLS kalau ada yang mengakali.
  const { data: dev, error } = await supabase.from("devices").select("id").eq("user_id", userId).eq("device_id", getDeviceId()).maybeSingle();
  if (error || dev) return true;
  _userIdCache = null;
  await supabase.auth.signOut();
  return false;
}

/** Jalankan langkah per tabel. Yang gagal tidak menghentikan yang lain, tapi error pertama tetap dilempar di akhir. */
async function perTabel<T>(daftar: readonly T[], langkah: (x: T) => Promise<void>): Promise<void> {
  let gagal: unknown;
  for (const x of daftar) {
    try {
      await langkah(x);
    } catch (error) {
      gagal ??= error;
    }
  }
  if (gagal) throw gagal;
}

const TABEL_DATA = SYNC_TABLES.filter((t) => !PROTECTED_TABLES.has(t));

interface HasilSync { uploaded: number; downloaded: number; ok: boolean }
const GAGAL: HasilSync = { uploaded: 0, downloaded: 0, ok: false };

// Tarikan dari cloud dibatasi tiap 30 detik biar hemat kuota. Dicatat terpisah dari cap waktu
// sinkron, supaya perubahan beruntun di HP ini tidak menunda tarikan terus-menerus.
const JEDA_TARIK_MS = 30_000;
let tarikTerakhir = 0;

export const syncService = {
  /** Unggah semua data lokal (kecuali sekolah & guru). Melempar error bila gagal. */
  async initialUpload(email: string): Promise<number> {
    let uploaded = 0;
    const detail: Record<string, number> = {};
    try {
      const userId = await getUserIdByEmail(email);
      if (!userId) {
        saveSyncLog({ at: Date.now(), action: "upload", ok: false, uploaded: 0, error: "Email tidak terdaftar di cloud" });
        return 0;
      }
      const now = Date.now();
      await perTabel(TABEL_DATA, async (table) => {
        const n = await unggahTabel(userId, table, await db.table(table).toArray(), now);
        if (n > 0) detail[table] = n;
        uploaded += n;
      });
      // Cap waktu sinkron sengaja tidak disentuh: perubahan dari HP lain belum ditarik di sini.
      saveSyncLog({ at: Date.now(), action: "upload", ok: uploaded > 0, uploaded, detail });
      return uploaded;
    } catch (error) {
      console.error("Initial upload failed:", error);
      this.resetSyncState(); // sinkron berikutnya mengulang penuh
      saveSyncLog({ at: Date.now(), action: "upload", ok: false, uploaded, error: (error as Error)?.message || "Upload gagal", detail });
      throw error;
    }
  },

  /** Tarik semua data cloud (kecuali sekolah & guru). Melempar error bila gagal. */
  async downloadAll(email: string): Promise<number> {
    try {
      const userId = await getUserIdByEmail(email);
      if (!userId) return 0;

      const mulai = Date.now();
      let count = 0;
      const detail: Record<string, number> = {};
      await perTabel(TABEL_DATA, async (table) => {
        const n = await tarikTabel(userId, table, { timpaSama: true });
        if (n > 0) detail[table] = n;
        count += n;
      });
      const dihapus = await tarikTombstone(userId);

      const berubah = [...Object.keys(detail), ...dihapus];
      if (berubah.length > 0) kabariDataCloud(berubah);
      saveLastSyncTimestamp(mulai);
      saveSyncLog({ at: Date.now(), action: "download", ok: count > 0, downloaded: count, detail });
      return count;
    } catch (error) {
      console.error("Download all failed:", error);
      saveSyncLog({ at: Date.now(), action: "download", ok: false, downloaded: 0, error: (error as Error)?.message || "Download gagal" });
      throw error;
    }
  },

  /** Kirim & tarik perubahan sejak sinkron terakhir; sinkron pertama = penuh. */
  async incrementalSync(email: string): Promise<HasilSync> {
    const now = Date.now();
    let uploaded = 0;
    let downloaded = 0;
    try {
      const userId = await getUserIdByEmail(email);
      if (!userId || !(await masihTerdaftar(userId))) return GAGAL;

      const lastSync = getLastSyncTimestamp();
      if (lastSync === 0) {
        uploaded = await this.initialUpload(email);
        downloaded = await this.downloadAll(email);
        saveLastSyncTimestamp(now); // waktu MULAI: perubahan selama proses ikut sinkron berikutnya
        return { uploaded, downloaded, ok: true };
      }

      const localTombstones = await db.tombstones.toArray();
      const localChanges = await getLocalChanges(lastSync);

      const kirimPerubahan = () => perTabel(Object.entries(localChanges), async ([table, rows]) => {
        uploaded += await unggahTabel(userId, table, rows, now);
      });
      const kirimPenghapusan = () => perTabel(localTombstones, async (tomb) => {
        const cloudTable = CLOUD_TABLE_MAP[tomb.entityType];
        if (!cloudTable || PROTECTED_TABLES.has(tomb.entityType)) return;
        // Data masih ada di lokal (dibuat ulang setelah dihapus): tombstone basi, jangan hapus cloud.
        if (await db.table(tomb.entityType).get(tomb.localId)) return;
        const { error: delErr } = await supabase.from(cloudTable).delete().eq("user_id", userId).eq("local_id", tomb.localId);
        if (delErr) throw new Error(`hapus ${cloudTable}: ${delErr.message}`);
        const { error: tombErr } = await supabase
          .from("cloud_tombstones")
          .upsert(
            { user_id: userId, entity_type: tomb.entityType, local_id: tomb.localId, deleted_at: now },
            { onConflict: "user_id,entity_type,local_id" }
          );
        if (tombErr) throw new Error(`tombstone: ${tombErr.message}`);
      });
      const tarikPerubahan = async () => {
        if (now - tarikTerakhir < JEDA_TARIK_MS) return;
        const sejak = lastSync - PULL_OVERLAP_MS;
        const berubah: string[] = [];
        try {
          await perTabel(SYNC_TABLES, async (table) => {
            const n = await tarikTabel(userId, table, { sejak });
            if (n > 0) berubah.push(table);
            downloaded += n;
          });
          berubah.push(...(await tarikTombstone(userId, sejak)));
          tarikTerakhir = now;
        } finally {
          if (berubah.length > 0) kabariDataCloud(berubah);
        }
      };
      await perTabel([kirimPerubahan, kirimPenghapusan, tarikPerubahan], (langkah) => langkah());

      // Hanya tombstone yang sudah terkirim; yang dicatat selama sinkron tetap menunggu giliran.
      await db.tombstones.bulkDelete(localTombstones.map((t) => t.id!));
      saveLastSyncTimestamp(now);
      saveSyncLog({ at: now, action: "sync", ok: true, uploaded, downloaded });
      return { uploaded, downloaded, ok: true };
    } catch (error) {
      // Cap waktu & tombstone lama dibiarkan, jadi semuanya dicoba lagi.
      console.error("Incremental sync failed:", error);
      saveSyncLog({ at: now, action: "sync", ok: false, uploaded, downloaded, error: (error as Error)?.message || "Sinkronisasi gagal" });
      return { ...GAGAL, uploaded, downloaded };
    }
  },

  /** Sekali saat cloud terhubung: ambil setelan akun sebelum sinkron pertama. */
  async siapkanSesi(email: string): Promise<void> {
    await pullHariAktif(email).catch(() => {});
    await probeWaliKolom().catch(() => {});
  },

  /** Tombol "Sync sekarang". Melempar error bila gagal. */
  async syncAll(email: string): Promise<HasilSync> {
    await this.siapkanSesi(email);
    tarikTerakhir = 0;
    const hasil = await this.incrementalSync(email);
    if (!hasil.ok) throw new Error("Sinkronisasi gagal");
    return hasil;
  },

  resetSyncState() {
    localStorage.removeItem(LAST_SYNC_KEY);
    _userIdCache = null;
    tarikTerakhir = 0;
  },
};

/** Cek sekali per sesi apakah kolom wali kelas sudah ada di cloud_classrooms; hanya bila ada, datanya ikut dikirim. */
async function probeWaliKolom(): Promise<void> {
  if (localStorage.getItem("bgy_wali_cloud") === "1" || sessionStorage.getItem("bgy_wali_probe")) return;
  sessionStorage.setItem("bgy_wali_probe", "1");
  const { error } = await supabase.from("cloud_classrooms").select("wali_kelas").limit(1);
  if (!error) localStorage.setItem("bgy_wali_cloud", "1");
}

/** Hari aktif disimpan per akun di teacher_settings (tabel guru tidak ikut sinkron); terapkan ke HP ini. */
export async function pullHariAktif(email: string): Promise<void> {
  const { data } = await supabase
    .from("teacher_settings")
    .select("hari_aktif_mode, hari_aktif_custom")
    .eq("email", email.toLowerCase().trim())
    .maybeSingle();
  if (!data?.hari_aktif_mode) return;
  const custom = data.hari_aktif_custom || "";
  localStorage.setItem("bgy_hari_aktif", data.hari_aktif_mode);
  localStorage.setItem("bgy_hari_aktif_custom", custom);
  const t = await db.teachers.orderBy("id").first();
  if (t && (t.hariAktifMode !== data.hari_aktif_mode || (t.hariAktifCustom || "") !== custom)) {
    await db.teachers.update(t.id, { hariAktifMode: data.hari_aktif_mode, hariAktifCustom: custom });
    window.dispatchEvent(new Event("data-changed"));
  }
}

function buildCloudRow(table: string, row: any, now: number): Record<string, any> {
  switch (table) {
    case "schools":
      return {
        nama: row.nama,
        jenjang: row.jenjang,
        logo_url: row.logoUrl || null,
        alamat: row.alamat || null,
        dibuat_pada: row.dibuatPada || now,
        diubah_pada: row.diubahPada || now,
        last_synced_at: now,
        version: 1,
      };
    case "teachers":
      return {
        nama: row.nama,
        email: row.email,
        sekolah_id: row.sekolahId || 0,
        tier: row.tier || "FREE",
        dibuat_pada: row.dibuatPada || now,
        diubah_pada: row.diubahPada || now,
        last_synced_at: now,
        version: 1,
      };
    case "academicYears":
      return {
        guru_id: row.guruId || 0,
        label: row.label,
        tanggal_mulai: row.tanggalMulai,
        tanggal_selesai: row.tanggalSelesai,
        semester_aktif: row.semesterAktif,
        diubah_pada: row.diubahPada || now,
        last_synced_at: now,
        version: 1,
      };
    case "classrooms":
      return {
        tahun_ajaran_id: row.tahunAjaranId || 0,
        guru_id: row.guruId || 0,
        nama: row.nama,
        status_aktif: !!row.statusAktif,
        allow_siswa_absen_mandiri: !!row.allowSiswaAbsenMandiri,
        // Hanya dikirim bila kolomnya sudah ada di cloud (lihat probeWaliKolom), supaya sinkron kelas tidak gagal.
        ...(localStorage.getItem("bgy_wali_cloud") === "1" ? { wali_kelas: row.waliKelas || null, wali_kelas_wa: row.waliKelasWa || null } : {}),
        dibuat_pada: row.dibuatPada || now,
        diubah_pada: row.diubahPada || now,
        last_synced_at: now,
        version: 1,
      };
    case "students":
      return {
        kelas_id: row.kelasId || 0,
        nama: row.nama,
        nisn: row.nisn || null,
        jenis_kelamin: row.jenisKelamin || null,
        no_wa_ortu: row.noWaOrtu || null,
        urutan: row.urutan || 0,
        status_aktif: !!row.statusAktif,
        absen_token: row.absenToken || null,
        dibuat_pada: row.dibuatPada || now,
        diubah_pada: row.diubahPada || now,
        last_synced_at: now,
        version: 1,
      };
    case "attendanceSessions":
      return {
        kelas_id: row.kelasId || 0,
        tanggal: row.tanggal,
        dibuat_pada: row.dibuatPada || now,
        diubah_pada: row.diubahPada || now,
        last_synced_at: now,
        version: 1,
      };
    case "attendanceRecords":
      return {
        sesi_id: row.sesiId || 0,
        siswa_id: row.siswaId || 0,
        status: row.status,
        catatan: row.catatan || null,
        diubah_pada: row.diubahPada || now,
        last_synced_at: now,
        version: 1,
      };
    case "calendarEntries":
      return {
        tahun_ajaran_id: row.tahunAjaranId || 0,
        tanggal: row.tanggal,
        jenis: row.jenis,
        keterangan: row.keterangan || null,
        sumber: row.sumber,
        diubah_pada: row.diubahPada || now,
        last_synced_at: now,
        version: 1,
      };
    default:
      return { last_synced_at: now, version: 1 };
  }
}

export function convertCloudToLocal(cloudRow: any): any {
  const localData: any = { id: cloudRow.local_id };
  for (const [key, value] of Object.entries(cloudRow)) {
    const camelKey = key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
    if (!["user_id", "local_id", "last_synced_at", "version", "id"].includes(key)) {
      localData[camelKey] = value;
    }
  }
  return localData;
}
