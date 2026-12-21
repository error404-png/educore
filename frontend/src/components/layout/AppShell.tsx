import React from "react";
import {
  BookOpen,
  Building2,
  CalendarCheck,
  CreditCard,
  GraduationCap,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { NavLink, useNavigate } from "react-router-dom";

import { DevQuickSwitchBar } from "@/components/DevQuickSwitchBar";
import { PersonalRagChatbot } from "@/components/PersonalRagChatbot";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/educore";

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

const NAV_BY_ROLE: Record<UserRole, NavItem[]> = {
  admin: [
    { label: "School Overview", to: "/admin", icon: LayoutDashboard },
    { label: "Fee Ledger", to: "/admin#fees", icon: IndianRupee, badge: "Immutable" },
    { label: "Leave Approvals", to: "/admin#leaves", icon: CalendarCheck },
    { label: "Classes & Staff", to: "/admin#classes", icon: Building2 },
  ],
  teacher: [
    { label: "Teacher Workspace", to: "/teacher", icon: LayoutDashboard },
    { label: "Assigned Classes", to: "/teacher#classes", icon: BookOpen },
    { label: "Salary & Payslips", to: "/teacher#payroll", icon: IndianRupee },
    { label: "Leave Requests", to: "/teacher#leaves", icon: CalendarCheck },
  ],
  parent: [
    { label: "Child Overview", to: "/parent", icon: LayoutDashboard },
    { label: "Exam Performance", to: "/parent#performance", icon: GraduationCap },
    { label: "Fee Ledger", to: "/parent#fees", icon: CreditCard },
  ],
  student: [
    { label: "My Learning Hub", to: "/student", icon: LayoutDashboard },
    { label: "Subjects & Marks", to: "/student#subjects", icon: BookOpen },
    { label: "Notes Vault", to: "/student#notes", icon: Users },
    { label: "AI Doubt-Solver", to: "/student#ai-tutor", icon: Sparkles, badge: "Phase 3" },
  ],
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, school, signOut } = useAuth();
  const navigate = useNavigate();

  if (!user) return null;

  const navItems = NAV_BY_ROLE[user.role];

  const handleLogout = async () => {
    await signOut();
    navigate("/login");
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <DevQuickSwitchBar />

      <div className="mx-auto flex min-h-[calc(100vh-44px)] max-w-[1440px]">
        {/* Sidebar */}
        <aside className="hidden w-64 shrink-0 flex-col border-r bg-white px-4 py-6 md:flex">
          <div className="mb-6 flex items-center gap-2.5 px-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold tracking-tight text-slate-900">EduCore</p>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                ERP + AI LMS
              </p>
            </div>
          </div>

          {school && (
            <div className="mb-5 rounded-lg border bg-slate-50/80 p-3">
              <p className="text-xs font-semibold text-slate-900">{school.name}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {school.board} • AY {school.academic_year}
              </p>
              <Badge variant="outline" className="mt-2 bg-white text-[10px]">
                {school.code}
              </Badge>
            </div>
          )}

          <nav className="flex-1 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.label}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      isActive && !item.to.includes("#")
                        ? "bg-primary/10 text-primary"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                    )
                  }
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </span>
                  {item.badge && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      {item.badge}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>

          <div className="mt-6 border-t pt-4">
            <div className="mb-3 flex items-center gap-2.5 px-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
                {user.full_name
                  .split(" ")
                  .map((n) => n[0])
                  .join("")
                  .slice(0, 2)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900">{user.full_name}</p>
                <p className="flex items-center gap-1 text-xs capitalize text-slate-500">
                  <ShieldCheck className="h-3 w-3 text-emerald-600" />
                  {user.role}
                </p>
              </div>
            </div>

            <Button variant="outline" size="sm" className="w-full justify-start" onClick={() => void handleLogout()}>
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </div>
        </aside>

        {/* Main Content */}
        <div className="flex flex-1 flex-col">
          <header className="flex items-center justify-between border-b bg-white px-4 py-3 md:px-8">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                {school?.name ?? "EduCore Portal"}
              </p>
              <h1 className="text-lg font-semibold capitalize text-slate-900">
                {user.role} Dashboard
              </h1>
            </div>
            <div className="flex items-center gap-3">
              <Badge variant={user.auth_mode === "jwt" ? "success" : "warning"}>
                {user.auth_mode === "jwt" ? "Supabase JWT" : "Dev Switch Mode"}
              </Badge>
              <Button variant="ghost" size="sm" className="md:hidden" onClick={() => void handleLogout()}>
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </header>

          <main className="flex-1 p-4 pb-20 md:p-8 md:pb-24">{children}</main>
        </div>
      </div>

      <PersonalRagChatbot />
    </div>
  );
}
