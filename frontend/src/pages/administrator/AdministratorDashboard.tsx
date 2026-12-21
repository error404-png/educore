import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  GraduationCap,
  IndianRupee,
  KeyRound,
  PlusCircle,
  Search,
  ServerCog,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { CHART_COLORS, CHART_GRID_COLOR, CHART_TICK_STYLE, CHART_TOOLTIP_STYLE } from "@/components/charts/chartTheme";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiRequest, getTargetSchoolId, setTargetSchoolId } from "@/lib/api";
import { cn, formatINR } from "@/lib/utils";
import { AdminDashboard } from "@/pages/admin/AdminDashboard";
import type {
  AuditLogItem,
  PlatformOverviewResponse,
  PlatformUserRow,
  ProvisionedCredentialResponse,
  SystemReadinessResponse,
} from "@/types/educore";

type PlatformTab = "overview" | "school-erp" | "users" | "audit";

export function AdministratorDashboard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab") as PlatformTab | null;
  const activeTab: PlatformTab =
    rawTab === "school-erp" || rawTab === "users" || rawTab === "audit" ? rawTab : "overview";
  const setActiveTab = (tab: PlatformTab) => setSearchParams(tab === "overview" ? {} : { tab });

  const [overview, setOverview] = useState<PlatformOverviewResponse | null>(null);
  const [platformUsers, setPlatformUsers] = useState<PlatformUserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [readiness, setReadiness] = useState<SystemReadinessResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Add School + Initial School Admin form
  const [schoolName, setSchoolName] = useState("");
  const [schoolCode, setSchoolCode] = useState("");
  const [schoolBoard, setSchoolBoard] = useState("CBSE");
  const [schoolCity, setSchoolCity] = useState("");
  const [schoolState, setSchoolState] = useState("Karnataka");
  const [initAdminName, setInitAdminName] = useState("");
  const [initAdminEmail, setInitAdminEmail] = useState("");
  const [initAdminPwd, setInitAdminPwd] = useState("EduCore@123");
  const [creatingSchool, setCreatingSchool] = useState(false);

  // Provision School Admin for existing school
  const [targetSchoolForAdmin, setTargetSchoolForAdmin] = useState("");
  const [saName, setSaName] = useState("");
  const [saEmail, setSaEmail] = useState("");
  const [saPhone, setSaPhone] = useState("");
  const [saPassword, setSaPassword] = useState("EduCore@123");
  const [creatingSa, setCreatingSa] = useState(false);

  const [issuedCred, setIssuedCred] = useState<ProvisionedCredentialResponse | null>(null);
  const [copiedCred, setCopiedCred] = useState(false);

  // Users filter
  const [userSchoolFilter, setUserSchoolFilter] = useState("all");
  const [userRoleFilter, setUserRoleFilter] = useState("all");
  const [userQuery, setUserQuery] = useState("");

  // Selected school for embedded ERP inspection
  const [erpSchoolId, setErpSchoolId] = useState<string>(() => getTargetSchoolId() || "");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [plat, users, logs, ready] = await Promise.all([
        apiRequest<PlatformOverviewResponse>("/schools/platform/overview"),
        apiRequest<PlatformUserRow[]>("/schools/platform/users"),
        apiRequest<AuditLogItem[]>("/schools/audit-logs").catch(() => []),
        apiRequest<SystemReadinessResponse>("/schools/system-readiness").catch(() => null),
      ]);
      setOverview(plat);
      setPlatformUsers(users);
      setAuditLogs(logs);
      setReadiness(ready);
      if (plat.schools.length > 0) {
        setTargetSchoolForAdmin((prev) => prev || plat.schools[0].id);
        setErpSchoolId((prev) => prev || plat.schools[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load platform administrator portal");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingSchool(true);
    try {
      const res = await apiRequest<{
        school: { id: string; name: string; code: string };
        school_admin_credentials?: ProvisionedCredentialResponse | null;
      }>("/schools/platform/schools", {
        method: "POST",
        body: JSON.stringify({
          name: schoolName,
          code: schoolCode,
          board: schoolBoard,
          city: schoolCity,
          state: schoolState,
          academic_year: "2025-26",
          admin_full_name: initAdminName.trim() || null,
          admin_email: initAdminEmail.trim() || null,
          admin_password: initAdminPwd.trim() || null,
        }),
      });
      setSchoolName("");
      setSchoolCode("");
      setSchoolCity("");
      setInitAdminName("");
      setInitAdminEmail("");
      if (res.school_admin_credentials) {
        setIssuedCred(res.school_admin_credentials);
      }
      setBanner(`Onboarded school "${res.school.name}" (${res.school.code}).`);
      await loadAll();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Failed to create school");
    } finally {
      setCreatingSchool(false);
    }
  };

  const handleProvisionSchoolAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetSchoolForAdmin) return;
    setCreatingSa(true);
    try {
      const cred = await apiRequest<ProvisionedCredentialResponse>(
        `/schools/platform/schools/${targetSchoolForAdmin}/school-admins`,
        {
          method: "POST",
          body: JSON.stringify({
            full_name: saName,
            email: saEmail,
            phone: saPhone.trim() || null,
            password: saPassword,
          }),
        },
      );
      setIssuedCred(cred);
      setSaName("");
      setSaEmail("");
      setSaPhone("");
      setBanner(`Issued School Admin credentials for ${cred.full_name} (${cred.school_code}).`);
      await loadAll();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Failed to provision School Admin");
    } finally {
      setCreatingSa(false);
    }
  };

  const handleToggleUserStatus = async (userId: string) => {
    try {
      const updated = await apiRequest<{ full_name: string; is_active: boolean }>(
        `/schools/platform/users/${userId}/toggle-active`,
        { method: "PATCH" },
      );
      setBanner(`${updated.full_name} is now ${updated.is_active ? "Active" : "Deactivated"}.`);
      await loadAll();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Failed to update user status");
    }
  };

  const handleCopyCredentials = async () => {
    if (!issuedCred) return;
    const txt = `School: ${issuedCred.school_name} (${issuedCred.school_code})\nRole: ${issuedCred.role}\nName: ${issuedCred.full_name}\nEmail: ${issuedCred.email}\nPassword: ${issuedCred.temporary_password}`;
    await navigator.clipboard?.writeText(txt).catch(() => undefined);
    setCopiedCred(true);
    setTimeout(() => setCopiedCred(false), 2000);
  };

  const openSchoolErp = (schoolId: string) => {
    setTargetSchoolId(schoolId);
    setErpSchoolId(schoolId);
    setActiveTab("school-erp");
  };

  if (loading) {
    return <div className="text-sm text-muted-foreground">Loading Kendra Labs Administrator console...</div>;
  }
  if (error || !overview) {
    return <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>;
  }

  return (
    <div className="space-y-5">
      {/* Mobile Quick Pills */}
      <div className="no-scrollbar touch-scroll flex items-center gap-1.5 overflow-x-auto pb-1 md:hidden">
        {[
          { id: "overview" as PlatformTab, label: "Schools & Admins" },
          { id: "school-erp" as PlatformTab, label: "Full School ERP" },
          { id: "users" as PlatformTab, label: `All Users (${platformUsers.length})` },
          { id: "audit" as PlatformTab, label: "Platform Audit" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors active:scale-95",
              activeTab === tab.id
                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                : "border-border bg-card text-muted-foreground",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Desktop Navigation Tabs */}
      <div className="hidden md:flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-2 shadow-sm">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "overview" as PlatformTab, label: "Platform Schools & Admins" },
            { id: "school-erp" as PlatformTab, label: "Full School ERP Access" },
            { id: "users" as PlatformTab, label: `All Platform Users (${platformUsers.length})` },
            { id: "audit" as PlatformTab, label: "Global Audit & Cloud" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors",
                activeTab === tab.id
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-muted",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <Badge variant="outline">Kendra Labs • Super-Admin</Badge>
      </div>

      {banner && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/10 px-3.5 py-2.5 text-xs text-foreground">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
            {banner}
          </span>
          <button type="button" className="shrink-0 font-semibold underline" onClick={() => setBanner(null)}>
            Dismiss
          </button>
        </div>
      )}

      {issuedCred && (
        <Card className="border-emerald-500/30 bg-emerald-500/5">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300">
                <KeyRound className="h-4 w-4" />
                Issued School Admin Credentials — {issuedCred.school_name}
              </CardTitle>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => void handleCopyCredentials()}>
                  {copiedCred ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedCred ? "Copied" : "Copy Credentials"}
                </Button>
                <button
                  type="button"
                  className="text-xs text-muted-foreground underline"
                  onClick={() => setIssuedCred(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid gap-2 text-xs sm:grid-cols-4">
            <div className="rounded-lg border bg-card p-2.5">
              <p className="text-[10px] text-muted-foreground">Name</p>
              <p className="font-semibold text-foreground">{issuedCred.full_name}</p>
            </div>
            <div className="rounded-lg border bg-card p-2.5">
              <p className="text-[10px] text-muted-foreground">Login Email</p>
              <p className="font-mono font-semibold text-foreground">{issuedCred.email}</p>
            </div>
            <div className="rounded-lg border bg-card p-2.5">
              <p className="text-[10px] text-muted-foreground">Temporary Password</p>
              <p className="font-mono font-semibold text-primary">{issuedCred.temporary_password}</p>
            </div>
            <div className="rounded-lg border bg-card p-2.5">
              <p className="text-[10px] text-muted-foreground">Employee Code</p>
              <p className="font-mono font-semibold text-foreground">{issuedCred.code_or_admission ?? "-"}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {activeTab === "overview" && (
        <>
          {/* Platform KPI Row */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Total Schools</CardDescription>
                <Building2 className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{overview.total_schools}</div>
                <p className="mt-1 text-xs text-muted-foreground">Multi-tenant campuses live</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Trained School Admins</CardDescription>
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{overview.total_school_admins}</div>
                <p className="mt-1 text-xs text-muted-foreground">Campus ERP operators</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Faculty &amp; Students</CardDescription>
                <Users className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {overview.total_teachers + overview.total_students}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {overview.total_teachers} teachers • {overview.total_students} students
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Platform Fee Volume</CardDescription>
                <IndianRupee className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{formatINR(overview.total_fee_collected_inr)}</div>
                <p className="mt-1 text-xs text-muted-foreground">Across all active schools</p>
              </CardContent>
            </Card>
          </div>

          {/* Interactive Schools Comparison Chart + Provisioned Schools List */}
          <div className="grid gap-6 lg:grid-cols-5">
            <Card className="lg:col-span-2">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <BarChart3 className="h-4 w-4 text-primary" />
                  Enrollment by School
                </CardTitle>
                <CardDescription className="text-xs">
                  Students &amp; teachers across onboarded campuses
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={overview.schools.map((s) => ({
                        code: s.code,
                        Students: s.students_count,
                        Teachers: s.teachers_count,
                        Admins: s.school_admins_count,
                      }))}
                      margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                      <XAxis dataKey="code" tick={CHART_TICK_STYLE} />
                      <YAxis allowDecimals={false} tick={CHART_TICK_STYLE} />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Bar dataKey="Students" fill={CHART_COLORS.primary} radius={[4, 4, 0, 0]} />
                      <Bar dataKey="Teachers" fill={CHART_COLORS.emerald} radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <GraduationCap className="h-4 w-4 text-primary" />
                  Onboarded Schools ({overview.schools.length})
                </CardTitle>
                <CardDescription>Click &ldquo;Inspect ERP&rdquo; to manage any school directly</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {overview.schools.map((s) => (
                  <div key={s.id} className="rounded-xl border bg-muted/40 p-3.5 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-foreground">{s.name}</p>
                          <Badge variant="outline">{s.code}</Badge>
                        </div>
                        <p className="mt-0.5 text-muted-foreground">
                          {s.board} • {s.city}, {s.state} • AY {s.academic_year}
                        </p>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => openSchoolErp(s.id)}>
                        Inspect ERP
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-3 border-t pt-2 text-[11px] text-muted-foreground">
                      <span>{s.school_admins_count} School Admin(s)</span>
                      <span>•</span>
                      <span>{s.teachers_count} Teachers</span>
                      <span>•</span>
                      <span>{s.students_count} Students</span>
                      <span>•</span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        Collected: {formatINR(s.fee_collected_inr)}
                      </span>
                    </div>
                    {s.school_admins.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {s.school_admins.map((a) => (
                          <span key={a.id} className="rounded-md border bg-card px-2 py-0.5 text-[11px]">
                            {a.full_name} ({a.email})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Add School + Provision School Admin Credentials Forms */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <PlusCircle className="h-4 w-4 text-primary" />
                  Add New School Tenant
                </CardTitle>
                <CardDescription>
                  Create a new school and optionally issue its first School Admin login immediately
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleCreateSchool(e)} className="space-y-3">
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Input
                      className="sm:col-span-2"
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      placeholder="School Name (e.g., Delhi Public School)"
                      required
                    />
                    <Input
                      value={schoolCode}
                      onChange={(e) => setSchoolCode(e.target.value)}
                      placeholder="Code (DPS-DEL-01)"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <Input value={schoolBoard} onChange={(e) => setSchoolBoard(e.target.value)} placeholder="CBSE" required />
                    <Input value={schoolCity} onChange={(e) => setSchoolCity(e.target.value)} placeholder="City" required />
                    <Input value={schoolState} onChange={(e) => setSchoolState(e.target.value)} placeholder="State" required />
                  </div>
                  <div className="rounded-lg border bg-muted/40 p-3 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Initial School Admin (Optional)
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Input
                        value={initAdminName}
                        onChange={(e) => setInitAdminName(e.target.value)}
                        placeholder="School Admin Full Name"
                      />
                      <Input
                        type="email"
                        value={initAdminEmail}
                        onChange={(e) => setInitAdminEmail(e.target.value)}
                        placeholder="admin@school.edu.in"
                      />
                    </div>
                    <Input
                      value={initAdminPwd}
                      onChange={(e) => setInitAdminPwd(e.target.value)}
                      placeholder="Temporary Password"
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={creatingSchool}>
                    {creatingSchool ? "Onboarding School..." : "Create School & Provision Admin"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <KeyRound className="h-4 w-4 text-primary" />
                  Add School Admin &amp; Issue Credentials
                </CardTitle>
                <CardDescription>
                  Provision credentials for the trained staff member who manages their school&apos;s ERP
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleProvisionSchoolAdmin(e)} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground/90">Target School</label>
                    <select
                      value={targetSchoolForAdmin}
                      onChange={(e) => setTargetSchoolForAdmin(e.target.value)}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-base text-foreground md:h-9 md:text-sm"
                    >
                      {overview.schools.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      value={saName}
                      onChange={(e) => setSaName(e.target.value)}
                      placeholder="Trained Coordinator Name"
                      required
                    />
                    <Input
                      type="email"
                      value={saEmail}
                      onChange={(e) => setSaEmail(e.target.value)}
                      placeholder="coordinator@school.edu.in"
                      required
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      value={saPhone}
                      onChange={(e) => setSaPhone(e.target.value)}
                      placeholder="Phone (+91-...)"
                    />
                    <Input
                      value={saPassword}
                      onChange={(e) => setSaPassword(e.target.value)}
                      placeholder="Temporary Password"
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={creatingSa || !targetSchoolForAdmin}>
                    {creatingSa ? "Creating Credentials..." : "Create School Admin Credentials"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {activeTab === "school-erp" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3 shadow-sm">
            <div className="flex items-center gap-2 text-xs">
              <ShieldCheck className="h-4 w-4 text-primary" />
              <span className="font-semibold text-foreground">Administrator School Context:</span>
            </div>
            <select
              value={erpSchoolId}
              onChange={(e) => {
                setTargetSchoolId(e.target.value);
                setErpSchoolId(e.target.value);
              }}
              className="h-10 rounded-md border border-input bg-background px-3 text-base text-foreground md:h-9 md:text-sm"
            >
              {overview.schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
          <AdminDashboard key={erpSchoolId} />
        </div>
      )}

      {activeTab === "users" && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <UserCheck className="h-4 w-4 text-primary" />
                  All Platform Users ({platformUsers.length})
                </CardTitle>
                <CardDescription>School Admins, Teachers, and Students across every campus</CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={userSchoolFilter}
                  onChange={(e) => setUserSchoolFilter(e.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground"
                >
                  <option value="all">All Schools</option>
                  {overview.schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code}
                    </option>
                  ))}
                </select>
                <select
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground"
                >
                  <option value="all">All Roles</option>
                  <option value="administrator">Administrator</option>
                  <option value="school_admin">School Admin</option>
                  <option value="teacher">Teacher</option>
                  <option value="student">Student</option>
                </select>
              </div>
            </div>
            <div className="relative mt-2">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground md:top-2.5" />
              <Input
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search name, email, or school code..."
                className="pl-9"
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {platformUsers
              .filter((u) => {
                if (userSchoolFilter !== "all" && u.school_id !== userSchoolFilter) return false;
                if (userRoleFilter !== "all" && u.role !== userRoleFilter) return false;
                const q = userQuery.trim().toLowerCase();
                if (!q) return true;
                return (
                  u.full_name.toLowerCase().includes(q) ||
                  u.email.toLowerCase().includes(q) ||
                  u.school_code.toLowerCase().includes(q)
                );
              })
              .map((u) => (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/40 p-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-semibold text-foreground">{u.full_name}</p>
                      <Badge variant="outline" className="capitalize">
                        {u.role.replace("_", " ")}
                      </Badge>
                      <Badge variant="secondary">{u.school_code}</Badge>
                    </div>
                    <p className="mt-0.5 text-muted-foreground">
                      {u.email} {u.code_or_admission ? `• ${u.code_or_admission}` : ""}
                    </p>
                  </div>
                  {u.role !== "administrator" && (
                    <Button size="sm" variant="outline" onClick={() => void handleToggleUserStatus(u.id)}>
                      {u.is_active ? "Deactivate" : "Activate"}
                    </Button>
                  )}
                </div>
              ))}
          </CardContent>
        </Card>
      )}

      {activeTab === "audit" && (
        <div className="space-y-5">
          {readiness && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ServerCog className="h-4 w-4 text-primary" />
                  Production &amp; Security Readiness ({readiness.environment})
                </CardTitle>
                <CardDescription>
                  Data source: <span className="font-mono">{readiness.data_source}</span> • Migrations 001–
                  {String(readiness.rls_migrations_ready).padStart(3, "0")}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                {readiness.checklist.map((item) => (
                  <div key={item.key} className="rounded-xl border bg-muted/40 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{item.label}</span>
                      <Badge variant={item.passed ? "success" : "warning"}>
                        {item.passed ? "Ready" : "Action Needed"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-muted-foreground">{item.hint}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldAlert className="h-4 w-4 text-primary" />
                Platform Audit Trail ({auditLogs.length})
              </CardTitle>
              <CardDescription>Immutable log of school onboarding, credentials, finance &amp; academics</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {auditLogs.map((log) => (
                <div key={log.id} className="rounded-xl border bg-muted/40 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {log.action}
                      </Badge>
                      <span className="font-semibold text-foreground">{log.actor_name}</span>
                      <span className="capitalize text-muted-foreground">({log.actor_role.replace("_", " ")})</span>
                    </div>
                    <span className="text-[10px] text-muted-foreground">
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-muted-foreground">{log.details}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
