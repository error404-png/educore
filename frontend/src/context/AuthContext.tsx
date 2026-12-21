import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

import {
  IS_DEMO_SWITCH_ENABLED,
  apiRequest,
  getStoredDevRole,
  setStoredDevRole,
  setTargetSchoolId,
} from "@/lib/api";
import { supabase } from "@/lib/supabase";
import type { AuthMeResponse, DemoAccountInfo, SchoolInfo, UserContext, UserRole } from "@/types/educore";

interface AuthState {
  user: UserContext | null;
  school: SchoolInfo | null;
  dataSource: "supabase" | "seed_fallback" | null;
  demoAccounts: DemoAccountInfo[];
  loading: boolean;
  error: string | null;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  switchDevRole: (role: UserRole) => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserContext | null>(null);
  const [school, setSchool] = useState<SchoolInfo | null>(null);
  const [dataSource, setDataSource] = useState<"supabase" | "seed_fallback" | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDemoAccounts = useCallback(async () => {
    if (!IS_DEMO_SWITCH_ENABLED) return;
    try {
      const accounts = await apiRequest<DemoAccountInfo[]>("/auth/demo-accounts", {}, null);
      setDemoAccounts(accounts);
    } catch {
      // Backend might disable demo accounts outside development
    }
  }, []);

  const refreshSession = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let hasSupabaseSession = false;
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        hasSupabaseSession = Boolean(data.session?.access_token);
      }

      const devRole = getStoredDevRole();
      if (!hasSupabaseSession && !devRole) {
        setUser(null);
        setSchool(null);
        setDataSource(null);
        return;
      }

      const me = await apiRequest<AuthMeResponse>("/auth/me");
      setUser(me.user);
      setSchool(me.school);
      setDataSource(me.data_source);
    } catch (err) {
      setUser(null);
      setSchool(null);
      setError(err instanceof Error ? err.message : "Failed to load user session");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDemoAccounts();
    void refreshSession();

    if (!supabase) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(() => {
      void refreshSession();
    });
    return () => subscription.unsubscribe();
  }, [loadDemoAccounts, refreshSession]);

  const signInWithPassword = useCallback(
    async (email: string, password: string) => {
      if (!supabase) {
        throw new Error(
          "Supabase Auth is not configured in .env yet. Use the DEV Quick-Switch bar or set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.",
        );
      }
      setError(null);
      const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
      if (authError) {
        throw authError;
      }
      setStoredDevRole(null);
      await refreshSession();
    },
    [refreshSession],
  );

  const signOut = useCallback(async () => {
    setStoredDevRole(null);
    setTargetSchoolId(null);
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setSchool(null);
    setDataSource(null);
  }, []);

  const switchDevRole = useCallback(
    async (role: UserRole) => {
      if (!IS_DEMO_SWITCH_ENABLED) return;
      setTargetSchoolId(null);
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (data.session) {
          await supabase.auth.signOut();
        }
      }
      setStoredDevRole(role);
      await refreshSession();
    },
    [refreshSession],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        school,
        dataSource,
        demoAccounts,
        loading,
        error,
        signInWithPassword,
        signOut,
        switchDevRole,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
