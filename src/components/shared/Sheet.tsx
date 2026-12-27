import { useLayoutEffect, useRef, type ReactNode } from "react";

interface Props {
  /** Nama popup untuk pembaca layar. */
  label: string;
  /** Dipanggil saat latar diketuk atau tombol Escape/kembali. Kosongkan bila popup tidak boleh ditutup begitu saja. */
  onClose?: () => void;
  /** Kartu di tengah layar. Bawaan: menempel di bawah pada HP, di tengah pada laptop. */
  tengah?: boolean;
  children: ReactNode;
}

/**
 * Popup bersama di atas <dialog>: selalu paling depan, fokus terkunci, dan Escape diurus browser.
 * Pasang saat dibutuhkan ({buka && <Sheet …>}), lepas untuk menutup.
 */
export function Sheet({ label, onClose, tengah = false, children }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    const fokus = document.activeElement as HTMLElement | null;
    dialog.showModal?.(); // browser lama tanpa showModal tetap menampilkan popup lewat kelas fixed di bawah
    // showModal memindahkan fokus ke tombol pertama; kembalikan ke kolom autoFocus bila ada.
    (dialog.contains(fokus) ? fokus! : panelRef.current!).focus();
    return () => dialog.close?.();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label={label}
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return; // "cancel" dari input file di dalam popup
        e.preventDefault();
        onClose?.();
      }}
      onClose={(e) => {
        // Ditutup paksa oleh browser (mis. Escape dua kali).
        const dialog = e.currentTarget;
        if (dialog.open || !dialog.isConnected) return;
        if (onClose) onClose();
        else dialog.showModal();
      }}
      className={`fixed inset-0 z-[1000] w-full h-full max-w-none max-h-none border-none bg-black/50 text-[var(--text)] flex justify-center animate-fade-in ${tengah ? "items-center p-4" : "items-end lg:items-center"}`}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`w-full max-h-[92%] overflow-y-auto overscroll-contain outline-none bg-[var(--card-bg)] px-4 ${tengah ? "max-w-[360px] rounded-2xl py-5" : "max-w-[420px] rounded-t-2xl lg:rounded-2xl pt-[18px] pb-[22px] animate-slide-up"}`}
        style={{ boxShadow: "var(--shadow-lg)" }}
      >
        {!tengah && <div className="w-12 h-1.5 bg-[var(--border)] rounded-full mx-auto mb-[14px] lg:hidden" />}
        {children}
      </div>
    </dialog>
  );
}

interface AksiProps {
  onBatal: () => void;
  onSimpan: () => void;
  teks?: string;
  teksSibuk?: string;
  sibuk?: boolean;
  nonaktif?: boolean;
}

/** Pasangan tombol Batal + Simpan untuk formulir. */
export function AksiForm({ onBatal, onSimpan, teks = "Simpan", teksSibuk = "Menyimpan...", sibuk = false, nonaktif = false }: AksiProps) {
  const tombol = "flex-1 py-[10px] px-[14px] rounded-[10px] font-bold text-[0.82rem] cursor-pointer";
  return (
    <div className="flex gap-2">
      <button type="button" onClick={onBatal} className={`${tombol} border-[1.5px] border-[var(--border)] bg-[var(--card-bg)] text-[var(--text)]`}>
        Batal
      </button>
      <button
        type="button"
        onClick={onSimpan}
        disabled={sibuk || nonaktif}
        className={`${tombol} text-white disabled:opacity-60 disabled:cursor-not-allowed`}
        style={{ background: "linear-gradient(135deg, #0ea5a0, #0d7a8a, #2d6a7f)" }}
      >
        {sibuk ? teksSibuk : teks}
      </button>
    </div>
  );
}
