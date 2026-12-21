import { GraduationCap, ShieldCheck, Sparkles, UserCheck, Users } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { useAuth } from "@/context/AuthContext";
import { IS_DEMO_SWITCH_ENABLED } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/educore";

const ROLE_META: Array<{
  role: UserRole;
  label: string;
  route: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { role: "admin", label: "Admin", route: "/admin", icon: ShieldCheck },
  { role: "teacher", label: "Teacher", route: "/teacher", icon: UserCheck },
  { role: "parent", label: "Parent", route: "/parent", icon: Users },
  { role: "student", label: "Student", route: "/student", icon: GraduationCap },
];

export function DevQuickSwitchBar() {
  const { user, demoAccounts, switchDevRole, dataSource } = useAuth();
  const navigate = useNavigate();

  if (!IS_DEMO_SWITCH_ENABLED) {
    return null;
  }

  const handleSwitch = async (role: UserRole, route: string) => {
    await switchDevRole(role);
    navigate(route);
  };

  return (
    <div className="border-b border-amber-300/70 bg-amber-50 px-3 pt-[calc(0.45rem+env(safe-area-inset-top))] pb-2 text-amber-950 md:px-4 md:py-2">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2">
        <div className="hidden items-center gap-2 text-xs font-medium sm:flex">
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/80 px-2 py-0.5 font-semibold text-amber-900">
            <Sparkles className="h-3 w-3" />
            DEV QUICK-SWITCH
          </span>
          <span className="hidden text-amber-800 lg:inline">
            Instant role preview ({dataSource === "supabase" ? "Supabase DB" : "Local Seed Mirror"})
          </span>
        </div>

        <div className="no-scrollbar touch-scroll flex w-full items-center gap-1.5 overflow-x-auto sm:w-auto">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-200/90 px-2 py-1 text-[10px] font-bold text-amber-900 sm:hidden">
            <Sparkles className="h-3 w-3" />
            DEMO
          </span>
          {ROLE_META.map(({ role, label, route, icon: Icon }) => {
            const active = user?.role === role;
            const account = demoAccounts.find((a) => a.role === role);
            return (
              <button
                key={role}
                type="button"
                title={account ? `${account.full_name} (${account.email})` : label}
                onClick={() => void handleSwitch(role, route)}
                className={cn(
                  "inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-all active:scale-95",
                  active
                    ? "border-amber-700 bg-amber-700 text-white shadow-sm"
                    : "border-amber-300 bg-white text-amber-900 hover:bg-amber-100",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
