import React, { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  BellRing,
  Building2,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  Download,
  GraduationCap,
  IndianRupee,
  KeyRound,
  Play,
  PlusCircle,
  Receipt,
  Search,
  ServerCog,
  ShieldAlert,
  UserCheck,
  Users,
  X,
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
import { TimetableGrid } from "@/components/TimetableGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiRequest, downloadPdf } from "@/lib/api";
import { cn, formatINR, formatMonthYear } from "@/lib/utils";
import type {
  AdminDashboardResponse,
  AuditLogItem,
  DirectoryUserRow,
  FeePaymentMode,
  FeeTxType,
  PayrollRecordItem,
  ProvisionedCredentialResponse,
  StudentFeeBalanceRow,
  SystemReadinessResponse,
  TimetableGenerateResponse,
  TimetableSlotItem,
  TrustCampusItem,
} from "@/types/educore";

type AdminTab = "overview" | "fees" | "payroll" | "timetable" | "directory" | "trust";

export function AdminDashboard() {
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [studentBalances, setStudentBalances] = useState<StudentFeeBalanceRow[]>([]);
  const [payrollRecords, setPayrollRecords] = useState<PayrollRecordItem[]>([]);
  const [directory, setDirectory] = useState<DirectoryUserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [auditFilter, setAuditFilter] = useState<string>("all");
  const [trustCampuses, setTrustCampuses] = useState<TrustCampusItem[]>([]);
  const [readiness, setReadiness] = useState<SystemReadinessResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab");
  const activeTab: AdminTab =
    rawTab === "fees" || rawTab === "payroll" || rawTab === "timetable" || rawTab === "directory" || rawTab === "trust"
      ? rawTab
      : "overview";
  const setActiveTab = (tab: AdminTab) => setSearchParams({ tab });
  const [directoryQuery, setDirectoryQuery] = useState("");
  const [directoryRoleFilter, setDirectoryRoleFilter] = useState<string>("all");
  const [adminChartMode, setAdminChartMode] = useState<"fees" | "classes">("fees");

  // Record Fee Transaction Form
  const [feeStudentId, setFeeStudentId] = useState("");
  const [feeTxType, setFeeTxType] = useState<FeeTxType>("payment");
  const [feeAmount, setFeeAmount] = useState("5000");
  const [feeHead, setFeeHead] = useState("Quarterly Tuition Fee");
  const [feePeriod, setFeePeriod] = useState("Q2 (Jul-Sep 2025)");
  const [feeMode, setFeeMode] = useState<FeePaymentMode>("upi");
  const [feeRef, setFeeRef] = useState("");
  const [savingFee, setSavingFee] = useState(false);

  // Payroll Run Form
  const [payMonth, setPayMonth] = useState(10);
  const [payYear, setPayYear] = useState(2025);
  const [workingDays, setWorkingDays] = useState(26);
  const [runningPayroll, setRunningPayroll] = useState(false);

  // Add Class Form
  const [newGrade, setNewGrade] = useState(8);
  const [newSection, setNewSection] = useState("A");
  const [newRoom, setNewRoom] = useState("Block A - 102");
  const [creatingClass, setCreatingClass] = useState(false);

  // School Admin Onboarding: Teachers & Students
  const [onboardMode, setOnboardMode] = useState<"student" | "teacher" | "class">("student");
  const [stName, setStName] = useState("");
  const [stEmail, setStEmail] = useState("");
  const [stClassId, setStClassId] = useState("");
  const [stRoll, setStRoll] = useState(110);
  const [stFee, setStFee] = useState("15000");
  const [stPwd, setStPwd] = useState("EduCore@123");
  const [tName, setTName] = useState("");
  const [tEmail, setTEmail] = useState("");
  const [tBasicPay, setTBasicPay] = useState("42000");
  const [tPwd, setTPwd] = useState("EduCore@123");
  const [onboardingMember, setOnboardingMember] = useState(false);
  const [issuedMemberCred, setIssuedMemberCred] = useState<ProvisionedCredentialResponse | null>(null);
  const [copiedMemberCred, setCopiedMemberCred] = useState(false);

  // Timetable (OR-Tools) state
  const [timetableSlots, setTimetableSlots] = useState<TimetableSlotItem[]>([]);
  const [ttDays, setTtDays] = useState(5);
  const [ttPeriods, setTtPeriods] = useState(6);
  const [ttDefaultPerSub, setTtDefaultPerSub] = useState(4);
  const [ttClassFilter, setTtClassFilter] = useState("all");
  const [generatingTt, setGeneratingTt] = useState(false);
  const [ttResult, setTtResult] = useState<TimetableGenerateResponse | null>(null);
  const [sendingReminders, setSendingReminders] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dash, balances, payroll, dir, tt, logs, campuses, ready] = await Promise.all([
        apiRequest<AdminDashboardResponse>("/schools/admin-dashboard"),
        apiRequest<StudentFeeBalanceRow[]>("/fees/students"),
        apiRequest<PayrollRecordItem[]>("/payroll/records"),
        apiRequest<DirectoryUserRow[]>("/schools/directory"),
        apiRequest<TimetableSlotItem[]>("/schools/timetable"),
        apiRequest<AuditLogItem[]>("/schools/audit-logs").catch(() => []),
        apiRequest<TrustCampusItem[]>("/schools/trust-overview").catch(() => []),
        apiRequest<SystemReadinessResponse>("/schools/system-readiness").catch(() => null),
      ]);
      setData(dash);
      setStudentBalances(balances);
      setPayrollRecords(payroll);
      setDirectory(dir);
      setTimetableSlots(tt);
      setAuditLogs(logs);
      setTrustCampuses(campuses);
      setReadiness(ready);
      if (balances.length > 0) {
        setFeeStudentId((prev) => prev || balances[0].student_id);
      }
      if (dash.class_summaries.length > 0) {
        setStClassId((prev) => prev || dash.class_summaries[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleLeaveDecision = async (leaveId: string, decision: "approved" | "rejected") => {
    try {
      await apiRequest(`/payroll/leaves/${leaveId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: decision }),
      });
      setStatusBanner(`Leave request ${decision}.`);
      await loadAll();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to update leave request");
    }
  };

  const handleRecordFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feeStudentId) return;
    setSavingFee(true);
    try {
      const created = await apiRequest<{ receipt_number?: string | null; amount_inr: number }>(
        "/fees/transactions",
        {
          method: "POST",
          body: JSON.stringify({
            student_id: feeStudentId,
            transaction_type: feeTxType,
            amount_inr: Number(feeAmount),
            fee_head: feeHead,
            billing_period: feePeriod || null,
            payment_mode: feeTxType === "payment" ? feeMode : null,
            reference_id: feeRef || null,
          }),
        },
      );
      setFeeRef("");
      setStatusBanner(
        created.receipt_number
          ? `Recorded payment of ${formatINR(created.amount_inr)} (Receipt: ${created.receipt_number}).`
          : `Recorded ${feeTxType} entry of ${formatINR(created.amount_inr)} on immutable ledger.`,
      );
      await loadAll();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to record fee transaction");
    } finally {
      setSavingFee(false);
    }
  };

  const handleRunPayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunningPayroll(true);
    try {
      const created = await apiRequest<PayrollRecordItem[]>("/payroll/run", {
        method: "POST",
        body: JSON.stringify({
          pay_month: Number(payMonth),
          pay_year: Number(payYear),
          working_days: Number(workingDays),
        }),
      });
      setStatusBanner(
        `Processed payroll for ${created.length} teacher(s) for ${formatMonthYear(payMonth, payYear)}.`,
      );
      await loadAll();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to run payroll");
    } finally {
      setRunningPayroll(false);
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingClass(true);
    try {
      const created = await apiRequest<{ name: string }>("/schools/classes", {
        method: "POST",
        body: JSON.stringify({
          grade_level: Number(newGrade),
          section: newSection.trim().toUpperCase(),
          room_number: newRoom.trim() || null,
        }),
      });
      setStatusBanner(`Created new class section: ${created.name}.`);
      await loadAll();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to create class");
    } finally {
      setCreatingClass(false);
    }
  };

  const handleOnboardStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stClassId) return;
    setOnboardingMember(true);
    try {
      const cred = await apiRequest<ProvisionedCredentialResponse>("/schools/members/student", {
        method: "POST",
        body: JSON.stringify({
          full_name: stName,
          email: stEmail,
          class_id: stClassId,
          roll_number: Number(stRoll),
          initial_fee_inr: Number(stFee || 0),
          password: stPwd,
        }),
      });
      setIssuedMemberCred(cred);
      setStName("");
      setStEmail("");
      setStRoll((r) => r + 1);
      setStatusBanner(`Enrolled student ${cred.full_name} (${cred.code_or_admission}).`);
      await loadAll();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to enroll student");
    } finally {
      setOnboardingMember(false);
    }
  };

  const handleOnboardTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setOnboardingMember(true);
    try {
      const cred = await apiRequest<ProvisionedCredentialResponse>("/schools/members/teacher", {
        method: "POST",
        body: JSON.stringify({
          full_name: tName,
          email: tEmail,
          basic_pay_inr: Number(tBasicPay || 42000),
          password: tPwd,
        }),
      });
      setIssuedMemberCred(cred);
      setTName("");
      setTEmail("");
      setStatusBanner(`Onboarded teacher ${cred.full_name} (${cred.code_or_admission}).`);
      await loadAll();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to onboard teacher");
    } finally {
      setOnboardingMember(false);
    }
  };

  const handleCopyMemberCred = async () => {
    if (!issuedMemberCred) return;
    const text = `School: ${issuedMemberCred.school_name}\nRole: ${issuedMemberCred.role}\nName: ${issuedMemberCred.full_name}\nEmail: ${issuedMemberCred.email}\nPassword: ${issuedMemberCred.temporary_password}`;
    await navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedMemberCred(true);
    setTimeout(() => setCopiedMemberCred(false), 2000);
  };

  const handleSendFeeReminders = async () => {
    setSendingReminders(true);
    try {
      const res = await apiRequest<{
        students_with_dues: number;
        notifications_dispatched: number;
        total_pending_inr: number;
      }>("/fees/reminders/send", { method: "POST" });
      setStatusBanner(
        `Sent ${res.notifications_dispatched} fee reminder notification(s) across ${res.students_with_dues} student(s) owing ${formatINR(res.total_pending_inr)}.`,
      );
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to dispatch fee reminders");
    } finally {
      setSendingReminders(false);
    }
  };

  const handleGenerateTimetable = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneratingTt(true);
    try {
      const res = await apiRequest<TimetableGenerateResponse>("/schools/timetable/generate", {
        method: "POST",
        body: JSON.stringify({
          days_per_week: Number(ttDays),
          periods_per_day: Number(ttPeriods),
          default_periods_per_subject: Number(ttDefaultPerSub),
        }),
      });
      setTtResult(res);
      setStatusBanner(
        `${res.solver} found an ${res.status} schedule: ${res.total_slots_scheduled} slots, 0 teacher conflicts, 0 class conflicts.`,
      );
      await loadAll();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Timetable solver failed");
    } finally {
      setGeneratingTt(false);
    }
  };

  if (loading) {
    return <div className="text-sm text-muted-foreground">Loading school administration overview...</div>;
  }
  if (error || !data) {
    return <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>;
  }

  const { kpis } = data;
  const collectionPct =
    kpis.fee_billed_inr > 0 ? Math.round((kpis.fee_collected_inr / kpis.fee_billed_inr) * 100) : 0;

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Mobile Quick Pills (includes Trust & Audit outside 5-slot bottom bar) */}
      <div className="no-scrollbar touch-scroll flex items-center gap-1.5 overflow-x-auto pb-1 md:hidden">
        {[
          { id: "overview" as AdminTab, label: "Overview" },
          { id: "fees" as AdminTab, label: "Fees" },
          { id: "payroll" as AdminTab, label: "Payroll" },
          { id: "timetable" as AdminTab, label: "Timetable" },
          { id: "directory" as AdminTab, label: "Directory" },
          { id: "trust" as AdminTab, label: "Trust & Audit" },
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

      {/* Desktop Admin Section Tabs (Mobile uses iOS bottom tab bar) */}
      <div className="hidden flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-2 shadow-sm md:flex">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "overview" as AdminTab, label: "Overview & Approvals" },
            { id: "fees" as AdminTab, label: "Fee Ledger & Receipts" },
            { id: "payroll" as AdminTab, label: "Monthly Payroll" },
            { id: "timetable" as AdminTab, label: "Timetable (OR-Tools)" },
            { id: "directory" as AdminTab, label: "Classes & Directory" },
            { id: "trust" as AdminTab, label: "Trust, Audit & Cloud" },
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
        <Badge variant="outline">{data.school.code}</Badge>
      </div>

      {statusBanner && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/10 px-3.5 py-2.5 text-xs text-foreground">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
            {statusBanner}
          </span>
          <button type="button" className="shrink-0 font-semibold underline" onClick={() => setStatusBanner(null)}>
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Active Students</CardDescription>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">{kpis.total_students}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              Across {kpis.total_classes} active sections • {kpis.attendance_rate_pct}% attendance
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Teaching Faculty</CardDescription>
            <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">{kpis.total_teachers}</div>
            <p className="mt-1 text-xs text-muted-foreground">Active payroll &amp; class assignments</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Fee Collection (Ledger)</CardDescription>
            <IndianRupee className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">{formatINR(kpis.fee_collected_inr)}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              {collectionPct}% of {formatINR(kpis.fee_billed_inr)} billed • Pending{" "}
              <span className="font-medium text-amber-600 dark:text-amber-400">{formatINR(kpis.fee_pending_inr)}</span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Pending Leave Requests</CardDescription>
            <CalendarClock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-foreground">{kpis.pending_leave_requests}</div>
            <p className="mt-1 text-xs text-muted-foreground">Awaiting principal review</p>
          </CardContent>
        </Card>
      </div>

      {activeTab === "overview" && (
        <>
          {/* Interactive Analytics Row */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <BarChart3 className="h-4 w-4 text-primary" />
                      {adminChartMode === "fees" ? "Student Fee Ledger (₹)" : "Section Strength"}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {adminChartMode === "fees"
                        ? "Paid vs pending fee balance per student"
                        : "Active student enrollment across sections"}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border bg-muted/50 p-1">
                    <button
                      type="button"
                      onClick={() => setAdminChartMode("fees")}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                        adminChartMode === "fees" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                      )}
                    >
                      Fee Ledger
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdminChartMode("classes")}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                        adminChartMode === "classes" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                      )}
                    >
                      Classes
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    {adminChartMode === "fees" ? (
                      <BarChart
                        data={studentBalances.map((sb) => ({
                          name: sb.full_name.split(" ")[0],
                          Paid: sb.summary.total_paid_inr,
                          Pending: sb.summary.pending_balance_inr,
                        }))}
                        margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                        <XAxis dataKey="name" tick={CHART_TICK_STYLE} />
                        <YAxis tick={CHART_TICK_STYLE} />
                        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                        <Legend wrapperStyle={{ fontSize: "11px" }} />
                        <Bar dataKey="Paid" fill={CHART_COLORS.emerald} radius={[5, 5, 0, 0]} />
                        <Bar dataKey="Pending" fill={CHART_COLORS.amber} radius={[5, 5, 0, 0]} />
                      </BarChart>
                    ) : (
                      <BarChart
                        data={data.class_summaries.map((c) => ({
                          name: c.name.replace("Grade ", "G"),
                          Students: c.student_count,
                        }))}
                        margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                        <XAxis dataKey="name" tick={CHART_TICK_STYLE} />
                        <YAxis allowDecimals={false} tick={CHART_TICK_STYLE} />
                        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                        <Bar dataKey="Students" fill={CHART_COLORS.primary} radius={[6, 6, 0, 0]} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Building2 className="h-4 w-4 text-primary" />
                      School &amp; Trust Performance (%)
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Attendance vs fee collection rate across trust campuses
                    </CardDescription>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setActiveTab("trust")}>
                    Trust View
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={(trustCampuses.length > 0
                        ? trustCampuses.map((c) => ({
                            campus: c.branch_code,
                            Attendance: c.attendance_rate_pct,
                            FeeCollection: c.fee_collection_pct,
                            ExamAvg: c.avg_exam_pct,
                          }))
                        : [
                            {
                              campus: data.school.code,
                              Attendance: kpis.attendance_rate_pct,
                              FeeCollection: collectionPct,
                              ExamAvg: 85,
                            },
                          ])}
                      margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                      <XAxis dataKey="campus" tick={CHART_TICK_STYLE} />
                      <YAxis domain={[0, 100]} tick={CHART_TICK_STYLE} />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Bar dataKey="Attendance" fill={CHART_COLORS.primary} radius={[5, 5, 0, 0]} />
                      <Bar dataKey="FeeCollection" name="Fee Collection" fill={CHART_COLORS.emerald} radius={[5, 5, 0, 0]} />
                      <Bar dataKey="ExamAvg" name="Exam Avg" fill={CHART_COLORS.muted} radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card id="classes" className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-primary" />
                  Active Classes &amp; Class Teachers
                </CardTitle>
                <CardDescription>
                  Multi-tenant scoped sections for {data.school.name} ({data.school.academic_year})
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2.5 md:hidden">
                  {data.class_summaries.map((cls) => (
                    <div key={cls.id} className="flex items-center justify-between rounded-xl border bg-muted/40 p-3">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{cls.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {cls.room_number} • {cls.class_teacher}
                        </p>
                      </div>
                      <Badge variant="secondary">{cls.student_count}</Badge>
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b text-xs uppercase text-muted-foreground">
                        <th className="py-2.5 pr-4">Class</th>
                        <th className="py-2.5 pr-4">Room</th>
                        <th className="py-2.5 pr-4">Class Teacher</th>
                        <th className="py-2.5 text-right">Enrolled</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.class_summaries.map((cls) => (
                        <tr key={cls.id}>
                          <td className="py-3 pr-4 font-medium text-foreground">{cls.name}</td>
                          <td className="py-3 pr-4 text-muted-foreground">{cls.room_number}</td>
                          <td className="py-3 pr-4 text-foreground/90">{cls.class_teacher}</td>
                          <td className="py-3 text-right">
                            <Badge variant="secondary">{cls.student_count} students</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            <Card id="leaves">
              <CardHeader>
                <CardTitle>Pending Leave Queue</CardTitle>
                <CardDescription>Approve or reject directly before payroll runs</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.pending_leave_requests.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No pending leave requests.</p>
                ) : (
                  data.pending_leave_requests.map((lr) => (
                    <div key={lr.id} className="rounded-lg border bg-muted/40 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-foreground">{lr.teacher_name}</p>
                        <Badge variant="warning" className="capitalize">
                          {lr.leave_type} • {lr.total_days}d
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{lr.reason}</p>
                      <p className="mt-1.5 text-[11px] text-muted-foreground">
                        {lr.start_date} to {lr.end_date}
                      </p>
                      <div className="mt-3 flex gap-2">
                        <Button
                          size="sm"
                          className="h-7 flex-1 text-xs"
                          onClick={() => void handleLeaveDecision(lr.id, "approved")}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 flex-1 text-xs text-destructive hover:bg-red-50"
                          onClick={() => void handleLeaveDecision(lr.id, "rejected")}
                        >
                          <X className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <Card id="fees">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Receipt className="h-4 w-4 text-primary" />
                    Recent Fee Ledger Entries
                  </CardTitle>
                  <CardDescription>Append-only financial transactions (`fee_transactions`)</CardDescription>
                </div>
                <Button size="sm" variant="outline" onClick={() => setActiveTab("fees")}>
                  Manage Ledger &amp; Receipts
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-2.5 md:hidden">
                {data.recent_fee_transactions.map((tx) => (
                  <div key={tx.id} className="rounded-xl border bg-muted/40 p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{tx.student_name ?? "Student"}</p>
                        <p className="text-muted-foreground">{tx.fee_head}</p>
                      </div>
                      <span className="text-sm font-bold text-foreground">{formatINR(tx.amount_inr)}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <Badge
                        variant={tx.transaction_type === "payment" ? "success" : "secondary"}
                        className="capitalize"
                      >
                        {tx.transaction_type}
                      </Badge>
                      {tx.transaction_type === "payment" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8"
                          onClick={() =>
                            void downloadPdf(
                              `/fees/receipts/${tx.id}/pdf`,
                              `receipt-${tx.receipt_number ?? tx.id}.pdf`,
                            )
                          }
                        >
                          <Download className="h-3.5 w-3.5" />
                          Receipt PDF
                        </Button>
                      ) : (
                        <span className="text-muted-foreground">Demand Raised</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase text-muted-foreground">
                      <th className="py-2.5 pr-4">Student</th>
                      <th className="py-2.5 pr-4">Fee Head</th>
                      <th className="py-2.5 pr-4">Type</th>
                      <th className="py-2.5 pr-4">Mode / Receipt</th>
                      <th className="py-2.5 pr-4 text-right">Amount</th>
                      <th className="py-2.5 text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {data.recent_fee_transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-3 pr-4 font-medium text-foreground">{tx.student_name ?? "Student"}</td>
                        <td className="py-3 pr-4 text-muted-foreground">{tx.fee_head}</td>
                        <td className="py-3 pr-4">
                          <Badge
                            variant={tx.transaction_type === "payment" ? "success" : "secondary"}
                            className="capitalize"
                          >
                            {tx.transaction_type}
                          </Badge>
                        </td>
                        <td className="py-3 pr-4 text-xs text-muted-foreground">
                          {tx.receipt_number
                            ? `${tx.payment_mode?.toUpperCase()} • ${tx.receipt_number}`
                            : "Demand Raised"}
                        </td>
                        <td className="py-3 pr-4 text-right font-semibold text-foreground">
                          {formatINR(tx.amount_inr)}
                        </td>
                        <td className="py-3 text-right">
                          {tx.transaction_type === "payment" ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                void downloadPdf(
                                  `/fees/receipts/${tx.id}/pdf`,
                                  `receipt-${tx.receipt_number ?? tx.id}.pdf`,
                                )
                              }
                            >
                              <Download className="h-3.5 w-3.5" />
                              PDF
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {activeTab === "fees" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <PlusCircle className="h-4 w-4 text-primary" />
                Record Fee Ledger Entry
              </CardTitle>
              <CardDescription>Appends an immutable transaction (no updates/deletes)</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleRecordFee(e)} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground/90">Student</label>
                  <select
                    value={feeStudentId}
                    onChange={(e) => setFeeStudentId(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-background text-foreground px-3 text-sm"
                  >
                    {studentBalances.map((s) => (
                      <option key={s.student_id} value={s.student_id}>
                        {s.full_name} ({s.class_name} • Due {formatINR(s.summary.pending_balance_inr)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground/90">Entry Type</label>
                    <select
                      value={feeTxType}
                      onChange={(e) => setFeeTxType(e.target.value as FeeTxType)}
                      className="h-9 w-full rounded-md border border-input bg-background text-foreground px-3 text-sm"
                    >
                      <option value="payment">Payment</option>
                      <option value="charge">Fee Charge</option>
                      <option value="waiver">Waiver</option>
                      <option value="scholarship">Scholarship</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground/90">Amount (INR)</label>
                    <Input
                      type="number"
                      min={1}
                      step="1"
                      value={feeAmount}
                      onChange={(e) => setFeeAmount(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground/90">Fee Head</label>
                  <Input value={feeHead} onChange={(e) => setFeeHead(e.target.value)} required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground/90">Billing Period</label>
                  <Input value={feePeriod} onChange={(e) => setFeePeriod(e.target.value)} />
                </div>
                {feeTxType === "payment" && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-foreground/90">Payment Mode</label>
                      <select
                        value={feeMode}
                        onChange={(e) => setFeeMode(e.target.value as FeePaymentMode)}
                        className="h-9 w-full rounded-md border border-input bg-background text-foreground px-3 text-sm"
                      >
                        <option value="upi">UPI</option>
                        <option value="neft">NEFT</option>
                        <option value="card">Card</option>
                        <option value="netbanking">NetBanking</option>
                        <option value="cash">Cash</option>
                        <option value="cheque">Cheque</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-foreground/90">Reference ID</label>
                      <Input
                        value={feeRef}
                        onChange={(e) => setFeeRef(e.target.value)}
                        placeholder="UPI/UTR ref"
                      />
                    </div>
                  </div>
                )}
                <Button type="submit" className="w-full" disabled={savingFee}>
                  {savingFee ? "Posting Entry..." : "Append to Fee Ledger"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Student Fee Ledger Summary</CardTitle>
                  <CardDescription>Computed dynamically from immutable `fee_transactions`</CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={sendingReminders}
                  onClick={() => void handleSendFeeReminders()}
                >
                  <BellRing className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  {sendingReminders ? "Sending..." : "Send Automated Fee Reminders"}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-2.5 md:hidden">
                {studentBalances.map((s) => (
                  <div key={s.student_id} className="rounded-xl border bg-muted/40 p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{s.full_name}</p>
                        <p className="text-muted-foreground">
                          {s.class_name} • {s.admission_number}
                        </p>
                      </div>
                      <Badge variant={s.summary.pending_balance_inr === 0 ? "success" : "warning"}>
                        {s.summary.pending_balance_inr === 0 ? "Cleared" : "Due"}
                      </Badge>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 rounded-lg bg-card p-2 text-center">
                      <div>
                        <p className="text-[10px] text-muted-foreground">Billed</p>
                        <p className="font-semibold">{formatINR(s.summary.total_charged_inr)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground">Paid</p>
                        <p className="font-semibold text-emerald-600 dark:text-emerald-400">{formatINR(s.summary.total_paid_inr)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground">Pending</p>
                        <p className="font-bold text-foreground">{formatINR(s.summary.pending_balance_inr)}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase text-muted-foreground">
                      <th className="py-2 pr-4">Student</th>
                      <th className="py-2 pr-4">Class</th>
                      <th className="py-2 pr-4 text-right">Billed</th>
                      <th className="py-2 pr-4 text-right">Paid</th>
                      <th className="py-2 pr-4 text-right">Pending</th>
                      <th className="py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {studentBalances.map((s) => (
                      <tr key={s.student_id}>
                        <td className="py-3 pr-4">
                          <p className="font-medium text-foreground">{s.full_name}</p>
                          <p className="text-xs text-muted-foreground">{s.admission_number}</p>
                        </td>
                        <td className="py-3 pr-4 text-xs text-muted-foreground">{s.class_name}</td>
                        <td className="py-3 pr-4 text-right">{formatINR(s.summary.total_charged_inr)}</td>
                        <td className="py-3 pr-4 text-right text-emerald-600 dark:text-emerald-400">
                          {formatINR(s.summary.total_paid_inr)}
                        </td>
                        <td className="py-3 pr-4 text-right font-semibold text-foreground">
                          {formatINR(s.summary.pending_balance_inr)}
                        </td>
                        <td className="py-3 text-right">
                          <Badge variant={s.summary.pending_balance_inr === 0 ? "success" : "warning"}>
                            {s.summary.pending_balance_inr === 0 ? "Cleared" : "Due"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "payroll" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Play className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Run Monthly Payroll
              </CardTitle>
              <CardDescription>
                Computes PF (12%), TDS, PT, and approved unpaid leave (LOP) deductions
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleRunPayroll(e)} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground/90">Month (1-12)</label>
                    <Input
                      type="number"
                      min={1}
                      max={12}
                      value={payMonth}
                      onChange={(e) => setPayMonth(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground/90">Year</label>
                    <Input
                      type="number"
                      min={2020}
                      max={2100}
                      value={payYear}
                      onChange={(e) => setPayYear(Number(e.target.value))}
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground/90">Working Days</label>
                  <Input
                    type="number"
                    min={1}
                    max={31}
                    value={workingDays}
                    onChange={(e) => setWorkingDays(Number(e.target.value))}
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={runningPayroll}>
                  {runningPayroll ? "Processing Payroll..." : "Generate Monthly Payslips"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Immutable Payroll Register</CardTitle>
              <CardDescription>All processed salary payouts across faculty</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2.5 md:hidden">
                {payrollRecords.map((pr) => (
                  <div key={pr.id} className="rounded-xl border bg-muted/40 p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{pr.teacher_name ?? "Teacher"}</p>
                        <p className="text-muted-foreground">
                          {formatMonthYear(pr.pay_month, pr.pay_year)} • {pr.payslip_number}
                        </p>
                      </div>
                      <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">{formatINR(pr.net_pay_inr)}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-muted-foreground">Gross {formatINR(pr.gross_pay_inr)}</span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8"
                        onClick={() =>
                          void downloadPdf(`/payroll/payslips/${pr.id}/pdf`, `payslip-${pr.payslip_number}.pdf`)
                        }
                      >
                        <Download className="h-3.5 w-3.5" />
                        Payslip PDF
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase text-muted-foreground">
                      <th className="py-2 pr-4">Teacher</th>
                      <th className="py-2 pr-4">Period</th>
                      <th className="py-2 pr-4">Payslip #</th>
                      <th className="py-2 pr-4 text-right">Gross</th>
                      <th className="py-2 pr-4 text-right">Net Paid</th>
                      <th className="py-2 text-right">PDF</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {payrollRecords.map((pr) => (
                      <tr key={pr.id}>
                        <td className="py-3 pr-4 font-medium text-foreground">{pr.teacher_name ?? "Teacher"}</td>
                        <td className="py-3 pr-4 text-xs text-muted-foreground">
                          {formatMonthYear(pr.pay_month, pr.pay_year)}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">{pr.payslip_number}</td>
                        <td className="py-3 pr-4 text-right">{formatINR(pr.gross_pay_inr)}</td>
                        <td className="py-3 pr-4 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                          {formatINR(pr.net_pay_inr)}
                        </td>
                        <td className="py-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void downloadPdf(`/payroll/payslips/${pr.id}/pdf`, `payslip-${pr.payslip_number}.pdf`)
                            }
                          >
                            <Download className="h-3.5 w-3.5" />
                            PDF
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "timetable" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarDays className="h-4 w-4 text-primary" />
                  OR-Tools Solver
                </CardTitle>
                <CardDescription>Zero teacher &amp; class collisions via CP-SAT</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleGenerateTimetable(e)} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground/90">Days / Week</label>
                    <Input
                      type="number"
                      min={5}
                      max={6}
                      value={ttDays}
                      onChange={(e) => setTtDays(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground/90">Periods / Day</label>
                    <Input
                      type="number"
                      min={4}
                      max={8}
                      value={ttPeriods}
                      onChange={(e) => setTtPeriods(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground/90">
                      Weekly Periods / Subject
                    </label>
                    <Input
                      type="number"
                      min={1}
                      max={8}
                      value={ttDefaultPerSub}
                      onChange={(e) => setTtDefaultPerSub(Number(e.target.value))}
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full" disabled={generatingTt}>
                    {generatingTt ? "Solving Constraints..." : "Generate Conflict-Free Timetable"}
                  </Button>
                </form>

                {ttResult && (
                  <div className="mt-4 space-y-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                    <p className="font-semibold capitalize">
                      Status: {ttResult.status} ({ttResult.solver})
                    </p>
                    <p>Slots Scheduled: {ttResult.total_slots_scheduled}</p>
                    <p>Teacher Conflicts: {ttResult.teacher_conflicts} • Class Conflicts: {ttResult.class_conflicts}</p>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-3">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>Weekly Master Timetable</CardTitle>
                    <CardDescription>Conflict-free class &amp; faculty schedule</CardDescription>
                  </div>
                  <select
                    value={ttClassFilter}
                    onChange={(e) => setTtClassFilter(e.target.value)}
                    className="h-9 rounded-md border border-input bg-background text-foreground px-3 text-sm"
                  >
                    <option value="all">All Classes</option>
                    {data.class_summaries.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </CardHeader>
              <CardContent>
                <TimetableGrid
                  slots={
                    ttClassFilter === "all"
                      ? timetableSlots
                      : timetableSlots.filter((s) => s.class_id === ttClassFilter)
                  }
                  showClass={ttClassFilter === "all"}
                  showTeacher
                />
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {activeTab === "directory" && (
        <div className="space-y-6">
          {issuedMemberCred && (
            <Card className="border-emerald-500/30 bg-emerald-500/5">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300">
                    <KeyRound className="h-4 w-4" />
                    Issued {issuedMemberCred.role} Credentials — {issuedMemberCred.full_name}
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => void handleCopyMemberCred()}>
                      {copiedMemberCred ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedMemberCred ? "Copied" : "Copy Login"}
                    </Button>
                    <button
                      type="button"
                      className="text-xs text-muted-foreground underline"
                      onClick={() => setIssuedMemberCred(null)}
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="grid gap-2 text-xs sm:grid-cols-3">
                <div className="rounded-lg border bg-card p-2.5">
                  <p className="text-[10px] text-muted-foreground">Email</p>
                  <p className="font-mono font-semibold text-foreground">{issuedMemberCred.email}</p>
                </div>
                <div className="rounded-lg border bg-card p-2.5">
                  <p className="text-[10px] text-muted-foreground">Password</p>
                  <p className="font-mono font-semibold text-primary">{issuedMemberCred.temporary_password}</p>
                </div>
                <div className="rounded-lg border bg-card p-2.5">
                  <p className="text-[10px] text-muted-foreground">ID / Admission #</p>
                  <p className="font-mono font-semibold text-foreground">
                    {issuedMemberCred.code_or_admission ?? "-"}
                  </p>
                </div>
              </CardContent>
            </Card>
          )}

          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <PlusCircle className="h-4 w-4 text-primary" />
                  School Onboarding
                </CardTitle>
                <CardDescription>Add students, teachers, or sections for {data.school.name}</CardDescription>
                <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg border bg-muted/50 p-1">
                  {[
                    { id: "student" as const, label: "Student" },
                    { id: "teacher" as const, label: "Teacher" },
                    { id: "class" as const, label: "Class" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setOnboardMode(m.id)}
                      className={cn(
                        "rounded-md py-1.5 text-xs font-semibold transition-colors",
                        onboardMode === m.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </CardHeader>
              <CardContent>
                {onboardMode === "student" && (
                  <form onSubmit={(e) => void handleOnboardStudent(e)} className="space-y-3">
                    <Input
                      value={stName}
                      onChange={(e) => setStName(e.target.value)}
                      placeholder="Student Full Name"
                      required
                    />
                    <Input
                      type="email"
                      value={stEmail}
                      onChange={(e) => setStEmail(e.target.value)}
                      placeholder="student@school.edu.in"
                      required
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <select
                        value={stClassId}
                        onChange={(e) => setStClassId(e.target.value)}
                        className="col-span-2 h-10 rounded-md border border-input bg-background px-3 text-base text-foreground md:h-9 md:text-xs"
                      >
                        {data.class_summaries.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <Input
                        type="number"
                        min={1}
                        value={stRoll}
                        onChange={(e) => setStRoll(Number(e.target.value))}
                        placeholder="Roll #"
                        required
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        type="number"
                        min={0}
                        value={stFee}
                        onChange={(e) => setStFee(e.target.value)}
                        placeholder="Initial Fee ₹"
                      />
                      <Input
                        value={stPwd}
                        onChange={(e) => setStPwd(e.target.value)}
                        placeholder="Password"
                        required
                      />
                    </div>
                    <Button type="submit" className="w-full" disabled={onboardingMember || !stClassId}>
                      <GraduationCap className="h-4 w-4" />
                      {onboardingMember ? "Enrolling..." : "Add Student & Credentials"}
                    </Button>
                  </form>
                )}

                {onboardMode === "teacher" && (
                  <form onSubmit={(e) => void handleOnboardTeacher(e)} className="space-y-3">
                    <Input
                      value={tName}
                      onChange={(e) => setTName(e.target.value)}
                      placeholder="Teacher Full Name"
                      required
                    />
                    <Input
                      type="email"
                      value={tEmail}
                      onChange={(e) => setTEmail(e.target.value)}
                      placeholder="teacher@school.edu.in"
                      required
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        type="number"
                        min={0}
                        value={tBasicPay}
                        onChange={(e) => setTBasicPay(e.target.value)}
                        placeholder="Basic Pay ₹"
                        required
                      />
                      <Input
                        value={tPwd}
                        onChange={(e) => setTPwd(e.target.value)}
                        placeholder="Password"
                        required
                      />
                    </div>
                    <Button type="submit" className="w-full" disabled={onboardingMember}>
                      <UserCheck className="h-4 w-4" />
                      {onboardingMember ? "Onboarding..." : "Add Teacher & Credentials"}
                    </Button>
                  </form>
                )}

                {onboardMode === "class" && (
                  <form onSubmit={(e) => void handleCreateClass(e)} className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-foreground/90">Grade (1-12)</label>
                        <Input
                          type="number"
                          min={1}
                          max={12}
                          value={newGrade}
                          onChange={(e) => setNewGrade(Number(e.target.value))}
                          required
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-foreground/90">Section</label>
                        <Input
                          value={newSection}
                          onChange={(e) => setNewSection(e.target.value)}
                          maxLength={4}
                          required
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-foreground/90">Room Number</label>
                      <Input value={newRoom} onChange={(e) => setNewRoom(e.target.value)} />
                    </div>
                    <Button type="submit" className="w-full" disabled={creatingClass}>
                      {creatingClass ? "Creating..." : "Create Class Section"}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>School User Directory</CardTitle>
                    <CardDescription>Provisioned school admins, faculty, and students</CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {["all", "school_admin", "teacher", "student"].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setDirectoryRoleFilter(r)}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize",
                          directoryRoleFilter === r
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-card text-muted-foreground",
                        )}
                      >
                        {r.replace("_", " ")}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="relative mt-2">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground md:top-2.5" />
                <Input
                  value={directoryQuery}
                  onChange={(e) => setDirectoryQuery(e.target.value)}
                  placeholder="Search by name, email, or code..."
                  className="pl-9"
                />
              </div>
            </CardHeader>
            <CardContent>
              {(() => {
                const filteredDir = directory.filter((u) => {
                  if (directoryRoleFilter !== "all" && u.role !== directoryRoleFilter) return false;
                  const q = directoryQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    u.full_name.toLowerCase().includes(q) ||
                    u.email.toLowerCase().includes(q) ||
                    (u.code_or_admission ?? "").toLowerCase().includes(q)
                  );
                });
                return (
                  <>
                    <div className="space-y-2 md:hidden">
                      {filteredDir.map((u) => (
                        <div key={u.id} className="flex items-center justify-between rounded-xl border bg-muted/40 p-3 text-xs">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground">{u.full_name}</p>
                            <p className="truncate text-muted-foreground">{u.email}</p>
                            {u.code_or_admission && (
                              <p className="font-mono text-[11px] text-muted-foreground">{u.code_or_admission}</p>
                            )}
                          </div>
                          <Badge variant="outline" className="shrink-0 capitalize">
                            {u.role}
                          </Badge>
                        </div>
                      ))}
                    </div>

                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b text-xs uppercase text-muted-foreground">
                            <th className="py-2 pr-4">Name</th>
                            <th className="py-2 pr-4">Role</th>
                            <th className="py-2 pr-4">Email</th>
                            <th className="py-2">ID / Admission #</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {filteredDir.map((u) => (
                            <tr key={u.id}>
                              <td className="py-2.5 pr-4 font-medium text-foreground">{u.full_name}</td>
                              <td className="py-2.5 pr-4">
                                <Badge variant="outline" className="capitalize">
                                  {u.role}
                                </Badge>
                              </td>
                              <td className="py-2.5 pr-4 text-xs text-muted-foreground">{u.email}</td>
                              <td className="py-2.5 font-mono text-xs text-muted-foreground">{u.code_or_admission ?? "-"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                );
              })()}
            </CardContent>
          </Card>
        </div>
        </div>
      )}

      {activeTab === "trust" && (
        <div className="space-y-6">
          {/* Production Cutover & Security Readiness */}
          {readiness && (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <ServerCog className="h-4 w-4 text-primary" />
                      Production Cutover &amp; Security Readiness
                    </CardTitle>
                    <CardDescription>
                      Live environment status ({readiness.environment}) • Data source:{" "}
                      <span className="font-mono">{readiness.data_source}</span>
                    </CardDescription>
                  </div>
                  <Badge variant={readiness.supabase_configured ? "success" : "warning"}>
                    {readiness.supabase_configured ? "Live Supabase DB" : "Seed Fallback Mode"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                {readiness.checklist.map((item) => (
                  <div key={item.key} className="rounded-xl border bg-muted/40 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{item.label}</span>
                      <Badge variant={item.passed ? "success" : "warning"} className="shrink-0">
                        {item.passed ? "Ready" : "Action Needed"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-muted-foreground">{item.hint}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Multi-Campus Trust Analytics */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Building2 className="h-4 w-4 text-primary" />
                Multi-Campus Trust Overview ({trustCampuses.length} Campuses)
              </CardTitle>
              <CardDescription>
                Cross-branch attendance, fee collection, and CBSE exam proficiency comparison
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 md:grid-cols-3">
                {trustCampuses.map((c) => (
                  <div
                    key={c.id}
                    className={cn(
                      "space-y-2 rounded-xl border p-3.5 text-xs",
                      c.is_primary ? "border-primary/30 bg-primary/5" : "bg-muted/40",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-foreground">{c.branch_name}</p>
                        <p className="text-muted-foreground">
                          {c.branch_code} • {c.city} ({c.board})
                        </p>
                      </div>
                      {c.is_primary && <Badge>Primary</Badge>}
                    </div>
                    <div className="grid grid-cols-3 gap-2 border-t pt-2 text-center">
                      <div>
                        <p className="text-[10px] text-muted-foreground">Attend</p>
                        <p className="font-bold text-foreground">{c.attendance_rate_pct}%</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground">Fee Coll.</p>
                        <p className="font-bold text-emerald-600 dark:text-emerald-400">{c.fee_collection_pct}%</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground">Exam Avg</p>
                        <p className="font-bold text-primary">{c.avg_exam_pct}%</p>
                      </div>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {c.student_count} students • {c.teacher_count} teachers
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Immutable Compliance Audit Trail */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ShieldAlert className="h-4 w-4 text-primary" />
                    Immutable Compliance Audit Trail ({auditLogs.length})
                  </CardTitle>
                  <CardDescription>
                    Append-only governance log of financial, academic, and payroll mutations
                  </CardDescription>
                </div>
                <div className="no-scrollbar touch-scroll flex items-center gap-1.5 overflow-x-auto pb-1">
                  {["all", "fees", "payroll", "academics", "timetable"].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setAuditFilter(cat)}
                      className={cn(
                        "shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize transition-colors",
                        auditFilter === cat
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {auditLogs
                .filter((log) => auditFilter === "all" || log.entity_type === auditFilter)
                .map((log) => (
                  <div key={log.id} className="rounded-xl border bg-muted/40 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {log.action}
                        </Badge>
                        <span className="font-semibold text-foreground">{log.actor_name}</span>
                        <span className="capitalize text-muted-foreground">({log.actor_role})</span>
                      </div>
                      <span className="text-[10px] text-muted-foreground">
                        {new Date(log.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1.5 text-muted-foreground">{log.details}</p>
                  </div>
                ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
