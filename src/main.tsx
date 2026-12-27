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
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <StorageGuard />
    <App />
  </React.StrictMode>
);

// Remove loading screen
setTimeout(() => {
  const ls = document.getElementById("loadingScreen");
  if (ls) {
    ls.style.opacity = "0";
    ls.style.transition = "opacity 0.4s";
    setTimeout(() => ls.remove(), 400);
  }
}, 600);

// Mode offline (lihat vite.config.ts). Didaftarkan setelah halaman selesai dimuat.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((err) => console.warn("[SW] gagal daftar:", err));
  });
}
