import { useState, type ReactNode } from "react";
import { AlertTriangle, Check, X } from "lucide-react";
import { Sheet } from "./Sheet";

interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

let resolveFn: ((value: boolean) => void) | null = null;
let openFn: ((opts: ConfirmOptions) => void) | null = null;

export function showConfirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    resolveFn = resolve;
    openFn?.(options);
  });
}

export function ConfirmDialogProvider() {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  openFn = setOpts;
  if (!opts) return null;

  const jawab = (value: boolean) => {
    setOpts(null);
    resolveFn?.(value);
    resolveFn = null;
  };

  return (
    <Sheet label={opts.title} onClose={() => jawab(false)}>
      <div className={`w-11 h-11 rounded-full flex items-center justify-center mb-3 ${
        opts.danger ? "bg-red-100 dark:bg-red-950/40" : "bg-amber-100 dark:bg-amber-950/40"
      }`}>
        <AlertTriangle size={22} className={opts.danger ? "text-[#ef4444]" : "text-[#f59e0b]"} />
      </div>
      <div className="text-[0.9rem] font-bold mb-2 text-[var(--text)]">{opts.title}</div>
      <p className="text-[var(--text-light)] text-[0.78rem] mb-[18px] leading-relaxed">{opts.message}</p>
      <div className="flex gap-2">
        <button
          onClick={() => jawab(false)}
          className="flex-1 flex items-center justify-center gap-[6px] py-[11px] px-[14px] rounded-[12px] border-[1.5px] border-[var(--border)] bg-[var(--card-bg)] text-[var(--text)] font-bold text-[0.82rem] cursor-pointer"
        >
          <X size={15} /> {opts.cancelText || "Batal"}
        </button>
        <button
          onClick={() => jawab(true)}
          className={`flex-1 flex items-center justify-center gap-[6px] py-[11px] px-[14px] rounded-[12px] text-white font-bold text-[0.82rem] cursor-pointer border-none ${
            opts.danger
              ? "bg-gradient-to-r from-[#ef4444] to-[#dc2626]"
              : "bg-gradient-to-r from-[#0ea5a0] to-[#0d7a8a]"
          }`}
        >
          <Check size={15} /> {opts.confirmText || "Lanjutkan"}
        </button>
      </div>
    </Sheet>
  );
}
