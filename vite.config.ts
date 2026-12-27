import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import path from "path";

export default defineConfig({
  plugins: [
    react(),
    // Supaya aplikasi bisa dibuka tanpa internet. Saat online, halaman tetap diambil
    // dari server (versi terbaru); salinan di HP hanya dipakai kalau jaringan mati/lambat.
    VitePWA({
      injectRegister: false, // didaftarkan di src/main.tsx
      manifest: false, // pakai public/manifest.json
      workbox: {
        globPatterns: ["index.html", "assets/*.{js,css}", "icons/*.png"],
        globIgnores: ["**/AdminPage-*"],
        directoryIndex: null, // "/" jangan langsung dari salinan, lewat aturan navigasi di bawah
        navigateFallback: null,
        skipWaiting: true,
        clientsClaim: true,
        inlineWorkboxRuntime: true,
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) => request.mode === "navigate" && !url.pathname.startsWith("/api/"),
            handler: async ({ request }) => {
              const jaringan = fetch(request);
              try {
                return await Promise.race([
                  jaringan,
                  new Promise<never>((_, tolak) => setTimeout(() => tolak(new Error("lambat")), 4000)),
                ]);
              } catch {
                return (await caches.match("/index.html", { ignoreSearch: true })) || jaringan;
              }
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 3000,
    open: true,
  },
});
