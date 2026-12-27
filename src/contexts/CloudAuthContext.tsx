import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { supabase } from "@/lib/supabase";

interface CloudUser {
  id: string;
  email: string;
  name: string;
  tier: string;
}

interface CloudAuthContextType {
  cloudEmail: string | null;
  cloudUser: CloudUser | null;
  isCloudConnected: boolean;
  loading: boolean;
  /** Email cloud tersimpan, tapi perangkat ini belum verifikasi kode email (sync berhenti). */
  needsVerify: boolean;
  refreshCloudUser: () => void;
  setCloudEmail: (email: string) => void;
  clearCloudEmail: () => void;
}

const CloudAuthContext = createContext<CloudAuthContextType | undefined>(undefined);

const CLOUD_EMAIL_KEY = "presensi_cloud_email";

export function CloudAuthProvider({ children }: { children: ReactNode }) {
  const [cloudEmail, setCloudEmailState] = useState<string | null>(() => {
    const stored = localStorage.getItem(CLOUD_EMAIL_KEY);

    if (!stored || stored === "null" || stored === "undefined" || !stored.trim()) {
      localStorage.removeItem(CLOUD_EMAIL_KEY);
      return null;
    }

    if (!stored.includes("@") || stored.length < 5) {
      console.warn("[CloudAuth] Invalid email format, clearing:", stored);
      localStorage.removeItem(CLOUD_EMAIL_KEY);
      return null;
    }

    return stored.toLowerCase().trim();
  });

  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [needsVerify, setNeedsVerify] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!cloudEmail) return;

    const fetchUser = async () => {
      setLoading(true);

      // Data cloud hanya bisa dibaca dengan sesi login (kode OTP) untuk email yang sama.
      const { data: sess } = await supabase.auth.getSession();
      const authUser = sess.session?.user;
      if (!authUser || authUser.email?.toLowerCase() !== cloudEmail) {
        setCloudUser(null);
        setNeedsVerify(true);
        setLoading(false);
        return;
      }
      setNeedsVerify(false);

      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, email, name, tier")
        .eq("auth_id", authUser.id)
        .limit(1);

      if (profiles && profiles.length > 0) {
        const p = profiles[0];
        setCloudUser({ id: p.id, email: p.email, name: p.name, tier: p.tier });
      } else {
        setCloudUser(null);
      }

      setLoading(false);
    };

    fetchUser();
  }, [cloudEmail, refreshKey]);

  // Login lewat link di email (alternatif kode) → muat ulang status cloud.
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") setRefreshKey((k) => k + 1);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const setCloudEmail = (email: string) => {
    const normal = email.toLowerCase().trim();
    localStorage.setItem(CLOUD_EMAIL_KEY, normal);
    setCloudEmailState(normal);
  };

  const clearCloudEmail = () => {
    localStorage.removeItem(CLOUD_EMAIL_KEY);
    setCloudEmailState(null);
    setCloudUser(null);
    setNeedsVerify(false);
  };

  const value = {
    cloudEmail,
    cloudUser,
    isCloudConnected: !!cloudUser,
    loading: cloudEmail !== null && loading,
    needsVerify: cloudEmail !== null && needsVerify,
    refreshCloudUser: () => setRefreshKey((k) => k + 1),
    setCloudEmail,
    clearCloudEmail,
  };

  return <CloudAuthContext.Provider value={value}>{children}</CloudAuthContext.Provider>;
}

export function useCloudAuth() {
  const context = useContext(CloudAuthContext);
  if (context === undefined) {
    throw new Error("useCloudAuth must be used within CloudAuthProvider");
  }
  return context;
}
