// PWA Install — simpan deferred prompt untuk dropdown "Install Aplikasi"
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  (window as any).__bgy_deferredPrompt = e;
  window.dispatchEvent(new Event("bgy_install_ready"));
});

window.addEventListener("appinstalled", () => {
  (window as any).__bgy_deferredPrompt = null;
});

import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { StorageGuard } from "./components/shared/StorageGuard";
import { tutupLayarPembuka } from "./lib/layar-pembuka";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <StorageGuard />
    <App />
  </React.StrictMode>
);

// Biasanya ditutup begitu data siap (AppContext); ini jaring pengaman kalau database macet.
setTimeout(tutupLayarPembuka, 4000);

// Setelah ada versi baru, potongan kode lama hilang dari server: muat ulang sekali untuk ambil yang baru.
window.addEventListener("vite:preloadError", (e) => {
  const KEY = "bgy_reload_versi";
  if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(KEY) || 0) < 30_000) return;
  e.preventDefault();
  sessionStorage.setItem(KEY, String(Date.now()));
  window.location.reload();
});

// Mode offline (lihat vite.config.ts). Didaftarkan setelah halaman selesai dimuat.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((err) => console.warn("[SW] gagal daftar:", err));
  });
}
