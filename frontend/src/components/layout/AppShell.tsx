import React, { useState } from "react";
import {
  BookOpen,
  Building2,
  CalendarCheck,
  CalendarDays,
  ClipboardEdit,
  ClipboardList,
  CreditCard,
  FileText,
  GraduationCap,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  X,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { DevQuickSwitchBar } from "@/components/DevQuickSwitchBar";
import { PersonalRagChatbot } from "@/components/PersonalRagChatbot";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/educore";

interface NavItem {
  label: string;
  shortLabel: string;
  tab: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  bottomNav?: boolean;
}

const NAV_BY_ROLE: Record<UserRole, NavItem[]> = {
  admin: [
    { label: "School Overview", shortLabel: "Home", tab: "overview", icon: LayoutDashboard, bottomNav: true },
    { label: "Fee Ledger", shortLabel: "Fees", tab: "fees", icon: IndianRupee, badge: "Ledger", bottomNav: true },
    { label: "Monthly Payroll", shortLabel: "Payroll", tab: "payroll", icon: CreditCard, bottomNav: true },
    { label: "Timetable (OR-Tools)", shortLabel: "Timetable", tab: "timetable", icon: CalendarDays, bottomNav: true },
    { label: "Classes & Directory", shortLabel: "Directory", tab: "directory", icon: Building2, bottomNav: true },
  ],
  teacher: [
    { label: "Overview & Leaves", shortLabel: "Home", tab: "overview", icon: LayoutDashboard, bottomNav: true },
    { label: "Mark Attendance", shortLabel: "Attend", tab: "attendance", icon: CalendarCheck, bottomNav: true },
    { label: "Enter Marks", shortLabel: "Marks", tab: "marks", icon: ClipboardEdit, bottomNav: true },
    { label: "Notes & RAG Vault", shortLabel: "Notes", tab: "notes", icon: FileText },
    { label: "AI Question Paper", shortLabel: "AI Paper", tab: "ai-paper", icon: Sparkles, badge: "Gemini", bottomNav: true },
    { label: "Timetable & Comms", shortLabel: "Schedule", tab: "comms", icon: CalendarDays, bottomNav: true },
    { label: "Payslips & Salary", shortLabel: "Payroll", tab: "payroll", icon: IndianRupee },
  ],
  parent: [
    { label: "Child Overview", shortLabel: "Home", tab: "overview", icon: LayoutDashboard, bottomNav: true },
    { label: "Performance & AI", shortLabel: "AI Insights", tab: "performance", icon: TrendingUp, badge: "AI", bottomNav: true },
    { label: "Fee Ledger & Receipts", shortLabel: "Fees", tab: "fees", icon: CreditCard, bottomNav: true },
    { label: "Timetable & Chat", shortLabel: "Schedule", tab: "timetable", icon: CalendarDays, bottomNav: true },
  ],
  student: [
    { label: "Learning Hub", shortLabel: "Home", tab: "overview", icon: LayoutDashboard, bottomNav: true },
    { label: "AI Doubt-Solver", shortLabel: "AI Tutor", tab: "ai-tutor", icon: Sparkles, badge: "RAG", bottomNav: true },
    { label: "Assignments", shortLabel: "Homework", tab: "assignments", icon: ClipboardList, bottomNav: true },
    { label: "Weekly Timetable", shortLabel: "Timetable", tab: "timetable", icon: CalendarDays, bottomNav: true },
    { label: "Subjects & Notes", shortLabel: "Notes", tab: "notes", icon: BookOpen },
  ],
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, school, signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (!user) return null;

  const navItems = NAV_BY_ROLE[user.role];
  const currentTab = searchParams.get("tab") || "overview";
  const bottomItems = navItems.filter((item) => item.bottomNav).slice(0, 5);

  const selectTab = (tab: string) => {
    setSearchParams({ tab });
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleLogout = async () => {
    setDrawerOpen(false);
    await signOut();
    navigate("/login");
  };

  const renderSidebarContent = (isMobileDrawer = false) => (
    <div className="flex h-full flex-col">
      <div className="mb-5 flex items-center justify-between px-1">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <p className="text-base font-bold tracking-tight text-foreground">EduCore</p>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              ERP + AI LMS
            </p>
          </div>
        </div>
        {isMobileDrawer && (
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setDrawerOpen(false)}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {school && (
        <div className="mb-5 rounded-xl border bg-muted/50 p-3">
          <p className="text-xs font-semibold text-foreground">{school.name}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {school.board} • AY {school.academic_year}
          </p>
          <Badge variant="outline" className="mt-2 bg-card text-[10px]">
            {school.code}
          </Badge>
        </div>
      )}

      <nav className="flex-1 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = currentTab === item.tab;
          return (
            <button
              key={item.tab}
              type="button"
              onClick={() => selectTab(item.tab)}
              className={cn(
                "flex min-h-[44px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors",
                active
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </span>
              {item.badge && (
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mt-4 space-y-2 border-t pt-4">
        <div className="mb-3 flex items-center gap-2.5 px-1">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
            {user.full_name
              .split(" ")
              .map((n) => n[0])
              .join("")
              .slice(0, 2)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">{user.full_name}</p>
            <p className="flex items-center gap-1 text-xs capitalize text-muted-foreground">
              <ShieldCheck className="h-3 w-3 text-emerald-500" />
              {user.role}
            </p>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          className="h-10 w-full justify-start md:h-9"
          onClick={toggleTheme}
        >
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          {theme === "dark" ? "Light Mode" : "Dark Mode"}
        </Button>

        <Button
          variant="outline"
          size="sm"
          className="h-10 w-full justify-start md:h-9"
          onClick={() => void handleLogout()}
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <DevQuickSwitchBar />

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] border-r bg-card px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))] shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      <div className="mx-auto flex min-h-[calc(100dvh-44px)] max-w-[1440px]">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 flex-col border-r bg-card px-4 py-6 md:flex">
          {renderSidebarContent(false)}
        </aside>

        {/* Main Content */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex items-center justify-between border-b bg-card/85 px-3 py-2.5 backdrop-blur-md md:static md:bg-card md:px-8 md:py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                aria-label="Open menu"
                onClick={() => setDrawerOpen(true)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border bg-muted/60 text-foreground active:scale-95 md:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {school?.name ?? "EduCore Portal"}
                </p>
                <h1 className="truncate text-base font-semibold capitalize text-foreground md:text-lg">
                  {user.role} Dashboard
                </h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
                onClick={toggleTheme}
                className="flex h-9 w-9 items-center justify-center rounded-lg border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-95"
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <Badge variant={user.auth_mode === "jwt" ? "success" : "secondary"} className="text-[11px]">
                {user.auth_mode === "jwt" ? "Supabase" : "Demo"}
              </Badge>
            </div>
          </header>

          <main className="flex-1 p-3 pb-[calc(6rem+env(safe-area-inset-bottom))] md:p-8 md:pb-24">
            {children}
          </main>
        </div>
      </div>

      {/* iOS-Style Mobile Bottom Tab Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/90 px-1 pt-1 pb-[calc(0.35rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur-lg md:hidden">
        <div className="grid grid-flow-col auto-cols-fr gap-0.5">
          {bottomItems.map((item) => {
            const Icon = item.icon;
            const active = currentTab === item.tab;
            return (
              <button
                key={item.tab}
                type="button"
                onClick={() => selectTab(item.tab)}
                className={cn(
                  "flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-medium transition-colors active:scale-95",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <div
                  className={cn(
                    "flex h-7 w-11 items-center justify-center rounded-full transition-colors",
                    active && "bg-primary/15",
                  )}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <span className="truncate max-w-full">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <PersonalRagChatbot />
    </div>
  );
}
