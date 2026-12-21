import { Building2, GraduationCap, ShieldAlert, Sparkles, UserCheck } from "lucide-react";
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
  { role: "administrator", label: "Administrator", route: "/administrator", icon: ShieldAlert },
  { role: "school_admin", label: "School Admin", route: "/school-admin", icon: Building2 },
  { role: "teacher", label: "Teacher", route: "/teacher", icon: UserCheck },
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
    <div className="border-b border-border bg-card/85 px-3 pt-[calc(0.45rem+env(safe-area-inset-top))] pb-2 text-foreground backdrop-blur-sm md:px-4 md:py-2">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2">
        <div className="hidden items-center gap-2 text-xs font-medium sm:flex">
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 font-semibold text-foreground">
            <Sparkles className="h-3 w-3 text-primary" />
            DEMO SWITCH
          </span>
          <span className="hidden text-muted-foreground lg:inline">
            Instant role preview ({dataSource === "supabase" ? "Supabase DB" : "Local Seed Mirror"})
          </span>
        </div>

        <div className="no-scrollbar touch-scroll flex w-full items-center gap-1.5 overflow-x-auto sm:w-auto">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-1 text-[10px] font-semibold text-muted-foreground sm:hidden">
            <Sparkles className="h-3 w-3 text-primary" />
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
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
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
