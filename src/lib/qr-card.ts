import QRCode from "qrcode";
import type { Student } from "@/types/entities";

export interface KartuQrOptions {
  namaKelas: string;
  namaSekolah?: string;
  /** Kosong = tanpa logo di tengah QR. */
  logoUrl?: string;
  /** Warna tema #rrggbb. */
  warna: string;
  baseUrl?: string;
}

// Kartu 60 × 72 mm digambar 12 px/mm (±305 dpi). Pratinjau dan PDF memakai gambar yang sama.
const PX = 12;
const LEBAR = 60;
const TINGGI = 72;
const FONT = '"Segoe UI", system-ui, sans-serif';

function muatGambar(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const gelapkan = (hex: string, f: number) => `rgb(${rgb(hex).map((v) => Math.round(v * f)).join(",")})`;
/** Teks putih, atau gelap bila warna tema terlalu terang. */
const warnaTeks = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return r * 0.299 + g * 0.587 + b * 0.114 > 170 ? "#1e293b" : "#ffffff";
};

/** Jalur persegi bersudut bulat (roundRect belum ada di iPhone/Android lama). */
function kotakBulat(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/** Tulis satu baris di tengah: huruf mengecil sampai muat, lalu dipotong "…" bila tetap kepanjangan. */
function tulisTengah(c: CanvasRenderingContext2D, teks: string, x: number, y: number, maks: number, besar: number, kecil: number, tebal: number) {
  let ukuran = besar;
  const pasang = () => { c.font = `${tebal} ${ukuran}px ${FONT}`; };
  pasang();
  while (ukuran > kecil && c.measureText(teks).width > maks) { ukuran--; pasang(); }
  let isi = teks;
  while (isi.length > 1 && c.measureText(isi).width > maks) isi = isi.replace(/…$/, "").slice(0, -1).trimEnd() + "…";
  c.fillText(isi, x, y);
}

function gambarKartu(siswa: Pick<Student, "id" | "nama" | "nisn" | "absenToken">, o: KartuQrOptions, logo: HTMLImageElement | null): HTMLCanvasElement {
  const W = LEBAR * PX, H = TINGGI * PX, tengah = W / 2;
  const kanvas = document.createElement("canvas");
  kanvas.width = W;
  kanvas.height = H;
  const c = kanvas.getContext("2d")!;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, W, H);

  const gradasi = c.createLinearGradient(0, 0, W, 0);
  gradasi.addColorStop(0, o.warna);
  gradasi.addColorStop(1, gelapkan(o.warna, 0.68));

  c.save();
  kotakBulat(c, 3, 3, W - 6, H - 6, 34);
  c.clip();

  // Kepala: pita warna dengan hiasan lingkaran
  const teks = warnaTeks(o.warna);
  c.fillStyle = gradasi;
  c.fillRect(0, 0, W, 122);
  c.fillStyle = "rgba(255,255,255,.13)";
  for (const [x, y, r] of [[650, 8, 105], [560, 128, 58], [36, 122, 72]]) {
    c.save();
    c.beginPath();
    c.rect(0, 0, W, 122);
    c.clip();
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }
  c.textAlign = "center";
  c.fillStyle = teks;
  if (o.namaSekolah) {
    tulisTengah(c, "KARTU PRESENSI SISWA", tengah, 44, W - 80, 21, 21, 600);
    tulisTengah(c, o.namaSekolah.toUpperCase(), tengah, 90, W - 80, 38, 22, 700);
  } else {
    tulisTengah(c, "KARTU PRESENSI SISWA", tengah, 76, W - 80, 38, 22, 700);
  }

  // QR: kotak hitam di atas putih supaya selalu mudah dipindai, apa pun warna temanya.
  // Level Q (bukan H): kotaknya lebih sedikit sehingga lebih besar di kertas, dan logo tengah masih dalam batas koreksi.
  const payload = o.baseUrl && siswa.absenToken ? `${o.baseUrl}/s/${siswa.absenToken}` : `PRESENSI:${siswa.id}`;
  const { modules } = QRCode.create(payload, { errorCorrectionLevel: "Q" });
  const kotak = Math.floor(540 / (modules.size + 8)); // +8 = batas putih standar 4 kotak tiap sisi
  const sisi = kotak * modules.size;
  const qx = Math.round((W - sisi) / 2);
  const qy = Math.round(410 - sisi / 2);
  c.fillStyle = "#111";
  for (let b = 0; b < modules.size; b++)
    for (let k = 0; k < modules.size; k++)
      if (modules.get(b, k)) c.fillRect(qx + k * kotak, qy + b * kotak, kotak, kotak);

  // Bingkai siku di luar batas putih QR
  const jarak = kotak * 4 + 6, siku = 62;
  const [kiri, atas, kanan, bawah] = [qx - jarak, qy - jarak, qx + sisi + jarak, qy + sisi + jarak];
  c.strokeStyle = o.warna;
  c.lineWidth = 8;
  c.lineCap = "round";
  c.lineJoin = "round";
  for (const [x, y, dx, dy] of [[kiri, atas, 1, 1], [kanan, atas, -1, 1], [kiri, bawah, 1, -1], [kanan, bawah, -1, -1]]) {
    c.beginPath();
    c.moveTo(x, y + dy * siku);
    c.arcTo(x, y, x + dx * siku, y, 22);
    c.lineTo(x + dx * siku, y);
    c.stroke();
  }

  if (logo) {
    const maks = sisi * 0.23;
    const skala = maks / Math.max(logo.naturalWidth, logo.naturalHeight);
    const lw = logo.naturalWidth * skala, lh = logo.naturalHeight * skala;
    c.fillStyle = "#fff";
    kotakBulat(c, tengah - lw / 2 - 9, 410 - lh / 2 - 9, lw + 18, lh + 18, 16);
    c.fill();
    c.drawImage(logo, tengah - lw / 2, 410 - lh / 2, lw, lh);
  }

  c.fillStyle = "#1e293b";
  tulisTengah(c, siswa.nama, tengah, siswa.nisn ? 728 : 740, W - 60, 40, 25, 700);
  if (siswa.nisn) {
    c.fillStyle = "#64748b";
    tulisTengah(c, `NISN ${siswa.nisn}`, tengah, 760, W - 80, 23, 23, 500);
  }

  // Label kelas
  c.font = `700 27px ${FONT}`;
  const lebarLabel = Math.min(W - 100, c.measureText(o.namaKelas).width + 60);
  c.fillStyle = gradasi;
  kotakBulat(c, tengah - lebarLabel / 2, 776, lebarLabel, 46, 23);
  c.fill();
  c.fillStyle = teks;
  tulisTengah(c, o.namaKelas, tengah, 809, lebarLabel - 40, 27, 18, 700);

  c.fillStyle = gradasi;
  c.fillRect(0, H - 22, W, 22);
  c.restore();

  c.strokeStyle = o.warna;
  c.lineWidth = 5;
  kotakBulat(c, 3, 3, W - 6, H - 6, 34);
  c.stroke();
  return kanvas;
}

/** Gambar satu kartu (data URL) untuk pratinjau. */
export async function pratinjauKartu(siswa: Student, o: KartuQrOptions): Promise<string> {
  return gambarKartu(siswa, o, o.logoUrl ? await muatGambar(o.logoUrl) : null).toDataURL("image/png");
}

/** PDF A4, 12 kartu per halaman. */
export async function generateQrCardsPdf(students: Student[], o: KartuQrOptions) {
  const { default: jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const cols = 3, rows = 4;
  const marginX = (210 - cols * LEBAR) / (cols + 1);
  const marginY = (297 - rows * TINGGI) / (rows + 1);
  const logo = o.logoUrl ? await muatGambar(o.logoUrl) : null;

  students.forEach((siswa, i) => {
    const pos = i % (cols * rows);
    if (i > 0 && pos === 0) doc.addPage();
    const x = marginX + (pos % cols) * (LEBAR + marginX);
    const y = marginY + Math.floor(pos / cols) * (TINGGI + marginY);
    // JPEG: jauh lebih cepat dan ringan daripada PNG di jsPDF.
    doc.addImage(gambarKartu(siswa, o, logo).toDataURL("image/jpeg", 0.92), "JPEG", x, y, LEBAR, TINGGI);
  });
  return doc;
}
