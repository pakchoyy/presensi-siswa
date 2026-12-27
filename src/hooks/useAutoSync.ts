import { useEffect, useRef } from "react";
import { useCloudAuth } from "@/contexts/CloudAuthContext";
import { useSyncDebounce } from "./useSyncDebounce";
import { useCloudRealtime } from "./useCloudRealtime";
import { syncService } from "@/services/sync.service";
import { useApp } from "@/contexts/AppContext";
import { canUse } from "@/lib/features";

const POLL_INTERVAL = 5 * 60 * 1000; // 5 menit (hemat kuota, cukup untuk kerja aktif)

export function useAutoSync() {
  const { cloudEmail, cloudUser, isCloudConnected: terhubung } = useCloudAuth();
  // Masa coba habis tanpa berlangganan: berhenti sinkron (data di HP tetap aman).
  const { tier } = useApp();
  const isCloudConnected = terhubung && canUse("cloud_sync", tier);
  const sync = useSyncDebounce(cloudEmail);
  const syncTimerRef = useRef<ReturnType<typeof setTimeout>>();

  const useRealtime = !!(cloudUser?.id && isCloudConnected);
  useCloudRealtime(
    cloudUser?.id || null,
    useRealtime
  );

  // Sync awal sekali saat app dibuka / cloud pertama terhubung
  useEffect(() => {
    if (!isCloudConnected || !cloudEmail) return;
    let batal = false;
    syncService.siapkanSesi(cloudEmail).then(() => { if (!batal) sync(true); });
    return () => { batal = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudEmail, isCloudConnected]);

  useEffect(() => {
    if (!isCloudConnected || !cloudEmail) return;

    const triggerSync = () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(() => sync(true), 2000);
    };

    const handleDataChange = (e: Event) => {
      // Perubahan yang datang dari cloud tidak perlu di-upload ulang
      if (!(e as CustomEvent).detail?.dariCloud) triggerSync();
    };

    window.addEventListener("data-changed", handleDataChange);

    const handleVisibility = () => {
      if (document.hidden) return;
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(() => sync(true), 1000);
    };
    const handleFocus = () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(() => sync(true), 1000);
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);

    const pollTimer = setInterval(() => sync(false), POLL_INTERVAL);

    return () => {
      window.removeEventListener("data-changed", handleDataChange);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [cloudEmail, isCloudConnected, sync]);
}

export function triggerAutoSync() {
  window.dispatchEvent(new Event("data-changed"));
}
