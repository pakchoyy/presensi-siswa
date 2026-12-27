/** Tutup layar pembuka (index.html) begitu aplikasi siap. Aman dipanggil berkali-kali. */
export function tutupLayarPembuka() {
  const el = document.getElementById("loadingScreen");
  if (!el) return;
  el.style.pointerEvents = "none";
  el.style.transition = "opacity 0.2s";
  el.style.opacity = "0";
  setTimeout(() => el.remove(), 200);
}
