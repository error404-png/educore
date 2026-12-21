import React, { useEffect, useState } from "react";
import { GraduationCap, Lock, Mail, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { IS_DEMO_SWITCH_ENABLED } from "@/lib/api";
import { isSupabaseClientConfigured } from "@/lib/supabase";
import type { UserRole } from "@/types/educore";

const ROLE_ROUTE: Record<UserRole, string> = {
  admin: "/admin",
  teacher: "/teacher",
  parent: "/parent",
  student: "/student",
};

export function LoginPage() {
  const { user, demoAccounts, signInWithPassword, switchDevRole } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("admin@vbps.edu.in");
  const [password, setPassword] = useState("EduCore@123");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      navigate(ROLE_ROUTE[user.role], { replace: true });
    }
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await signInWithPassword(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDevEnter = async (role: UserRole) => {
    setError(null);
    await switchDevRole(role);
    navigate(ROLE_ROUTE[role]);
  };

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-gradient-to-br from-slate-50 via-indigo-50/40 to-slate-100 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-md">
            <GraduationCap className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">EduCore</h1>
          <p className="mt-1 text-sm text-slate-600">
            Multi-Tenant School ERP &amp; AI-Native LMS
          </p>
        </div>

        <Card className="border-slate-200/80 shadow-md">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Sign in to your school portal</CardTitle>
              <Badge variant={isSupabaseClientConfigured ? "success" : "secondary"}>
                {isSupabaseClientConfigured ? "Supabase Auth" : "Local Dev"}
              </Badge>
            </div>
            <CardDescription>
              Use your school-issued credentials to access your role workspace.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700" htmlFor="email">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-9"
                    placeholder="name@vbps.edu.in"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700" htmlFor="password">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-9"
                    required
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              )}

              <Button type="submit" className="h-11 w-full md:h-9" disabled={submitting}>
                {submitting ? "Signing in..." : "Sign In with Supabase"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {IS_DEMO_SWITCH_ENABLED && (
          <Card className="border-amber-300 bg-amber-50/70">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-1.5 text-sm text-amber-950">
                <Sparkles className="h-4 w-4 text-amber-700" />
                DEV Mode — Demo Quick-Switch
              </CardTitle>
              <CardDescription className="text-xs text-amber-800">
                Jump directly into any seeded role view (password for Supabase Auth is{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">EduCore@123</code>).
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2">
              {(demoAccounts.length > 0
                ? demoAccounts
                : [
                    { user_id: "1", role: "admin" as UserRole, full_name: "Rajeshwar Iyer", email: "admin@vbps.edu.in", subtitle: "ERP Admin" },
                    { user_id: "2", role: "teacher" as UserRole, full_name: "Ananya Deshmukh", email: "ananya.deshmukh@vbps.edu.in", subtitle: "Teacher" },
                    { user_id: "3", role: "parent" as UserRole, full_name: "Meera Nair", email: "meera.nair@gmail.com", subtitle: "Parent" },
                    { user_id: "4", role: "student" as UserRole, full_name: "Aarav Nair", email: "aarav.nair@vbps.edu.in", subtitle: "Student" },
                  ]
              ).map((acc) => (
                <button
                  key={acc.role}
                  type="button"
                  onClick={() => void handleDevEnter(acc.role)}
                  className="min-h-[60px] rounded-xl border border-amber-300 bg-white p-3 text-left transition hover:border-amber-500 hover:bg-amber-50 active:scale-95"
                >
                  <p className="text-xs font-semibold capitalize text-slate-900">{acc.role}</p>
                  <p className="truncate text-xs font-medium text-slate-700">{acc.full_name}</p>
                  <p className="truncate text-[11px] text-slate-500">{acc.email}</p>
                </button>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
