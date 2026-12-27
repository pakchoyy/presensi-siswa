import { Component, type ReactNode } from "react";

/** Penangkap error halaman: tampilkan tombol muat ulang, bukan layar kosong. */
export class GagalMuat extends Component<{ children: ReactNode }, { gagal: boolean }> {
  state = { gagal: false };

  static getDerivedStateFromError() {
    return { gagal: true };
  }

  render() {
    if (!this.state.gagal) return this.props.children;
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
        <div className="text-[0.95rem] font-bold text-[var(--text)]">Halaman gagal dimuat</div>
        <div className="text-[0.78rem] text-[var(--text-light)]">Cek koneksi internet, lalu muat ulang. Data presensi tetap aman.</div>
        <button onClick={() => window.location.reload()} className="px-5 py-[10px] rounded-[10px] bg-[#0ea5a0] text-white font-bold text-[0.82rem] border-none cursor-pointer">
          Muat ulang
        </button>
      </div>
    );
  }
}
