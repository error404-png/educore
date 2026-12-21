import React, { useEffect, useState } from "react";
import { ArrowLeft, GraduationCap, Lock, Mail, Moon, Sparkles, Sun } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { IS_DEMO_SWITCH_ENABLED } from "@/lib/api";
import { isSupabaseClientConfigured } from "@/lib/supabase";
import type { UserRole } from "@/types/educore";

const ROLE_ROUTE: Record<UserRole, string> = {
  administrator: "/administrator",
  school_admin: "/school-admin",
  admin: "/school-admin",
  teacher: "/teacher",
  parent: "/parent",
  student: "/student",
};

export function LoginPage() {
  const { user, demoAccounts, signInWithPassword, switchDevRole } = useAuth();
  const { theme, toggleTheme } = useTheme();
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
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center bg-background px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-foreground">
      <button
        type="button"
        onClick={() => navigate("/")}
        className="fixed left-4 top-[calc(1rem+env(safe-area-inset-top))] flex h-10 items-center gap-1.5 rounded-full border bg-card px-3 text-xs font-medium text-muted-foreground shadow-sm transition hover:bg-muted hover:text-foreground active:scale-95"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Kendra Labs</span>
      </button>

      <button
        type="button"
        onClick={toggleTheme}
        aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
        className="fixed right-4 top-[calc(1rem+env(safe-area-inset-top))] flex h-10 items-center gap-1.5 rounded-full border bg-card px-3 text-xs font-medium text-muted-foreground shadow-sm transition hover:bg-muted hover:text-foreground active:scale-95"
      >
        {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        <span>{theme === "dark" ? "Light" : "Dark"}</span>
      </button>

      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <GraduationCap className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">EduCore</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Multi-Tenant School ERP &amp; AI-Native LMS
          </p>
        </div>

        <Card className="shadow-sm">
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
                <label className="text-xs font-medium text-muted-foreground" htmlFor="email">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground md:top-2.5" />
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
                <label className="text-xs font-medium text-muted-foreground" htmlFor="password">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground md:top-2.5" />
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
                <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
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
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-1.5 text-sm">
                <Sparkles className="h-4 w-4 text-primary" />
                Demo Quick-Switch
              </CardTitle>
              <CardDescription className="text-xs">
                Jump directly into any seeded role view (password for Supabase Auth is{" "}
                <code className="rounded bg-muted px-1 py-0.5 font-mono text-foreground">EduCore@123</code>).
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2">
              {(demoAccounts.length > 0
                ? demoAccounts
                : [
                    { user_id: "0", role: "administrator" as UserRole, full_name: "Manish Ramlani", email: "manish@kendralabs.in", subtitle: "Developer Admin" },
                    { user_id: "1", role: "school_admin" as UserRole, full_name: "Rajeshwar Iyer", email: "admin@vbps.edu.in", subtitle: "School Admin" },
                    { user_id: "2", role: "teacher" as UserRole, full_name: "Ananya Deshmukh", email: "ananya.deshmukh@vbps.edu.in", subtitle: "Teacher" },
                    { user_id: "4", role: "student" as UserRole, full_name: "Aarav Nair", email: "aarav.nair@vbps.edu.in", subtitle: "Student" },
                  ]
              ).map((acc) => (
                <button
                  key={acc.role}
                  type="button"
                  onClick={() => void handleDevEnter(acc.role)}
                  className="min-h-[60px] rounded-xl border bg-muted/40 p-3 text-left transition hover:border-primary/40 hover:bg-muted active:scale-95"
                >
                  <p className="text-xs font-semibold capitalize text-primary">
                    {acc.role.replace("_", " ")}
                  </p>
                  <p className="truncate text-xs font-medium text-foreground">{acc.full_name}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{acc.email}</p>
                </button>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
