import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  BarChart3,
  BellRing,
  CalendarCheck,
  CalendarDays,
  CreditCard,
  Download,
  GraduationCap,
  MessageSquare,
  Receipt,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { CHART_COLORS, CHART_GRID_COLOR, CHART_TICK_STYLE, CHART_TOOLTIP_STYLE } from "@/components/charts/chartTheme";
import { MarkdownContent } from "@/components/MarkdownContent";
import { TimetableGrid } from "@/components/TimetableGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiRequest, downloadPdf } from "@/lib/api";
import { cn, formatINR } from "@/lib/utils";
import type {
  MessageItem,
  MessagingContact,
  NotificationItem,
  ParentDashboardResponse,
  ParentTrajectoryAnalysis,
  SubjectMasteryItem,
  TimetableSlotItem,
} from "@/types/educore";

type ParentTab = "overview" | "performance" | "fees" | "timetable";

const VALID_PARENT_TABS: ParentTab[] = ["overview", "performance", "fees", "timetable"];

export function ParentDashboard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<ParentDashboardResponse | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const rawTab = searchParams.get("tab") as ParentTab | null;
  const activeTab: ParentTab = rawTab && VALID_PARENT_TABS.includes(rawTab) ? rawTab : "overview";

  const setActiveTab = useCallback(
    (tab: ParentTab) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (tab === "overview") next.delete("tab");
        else next.set("tab", tab);
        return next;
      });
    },
    [setSearchParams],
  );

  const [analysisByStudent, setAnalysisByStudent] = useState<Record<string, ParentTrajectoryAnalysis>>({});
  const [masteryByStudent, setMasteryByStudent] = useState<Record<string, SubjectMasteryItem[]>>({});
  const [analyzing, setAnalyzing] = useState(false);
  const [overviewChartMode, setOverviewChartMode] = useState<"exams" | "mastery">("exams");

  const [timetableSlots, setTimetableSlots] = useState<TimetableSlotItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [contacts, setContacts] = useState<MessagingContact[]>([]);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [recipientId, setRecipientId] = useState("");
  const [msgSubject, setMsgSubject] = useState("");
  const [msgBody, setMsgBody] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dash, tt, notifs, msgContacts, msgList] = await Promise.all([
        apiRequest<ParentDashboardResponse>("/academics/parent-dashboard"),
        apiRequest<TimetableSlotItem[]>("/schools/timetable"),
        apiRequest<NotificationItem[]>("/schools/notifications"),
        apiRequest<MessagingContact[]>("/academics/messaging/contacts"),
        apiRequest<MessageItem[]>("/academics/messages"),
      ]);
      setData(dash);
      setTimetableSlots(tt);
      setNotifications(notifs);
      setContacts(msgContacts);
      setMessages(msgList);
      if (dash.children.length > 0) {
        const firstId = dash.children[0].student_id;
        setSelectedStudentId((prev) => prev || firstId);
        const masteryEntries = await Promise.all(
          dash.children.map(async (c) => {
            const rows = await apiRequest<SubjectMasteryItem[]>(
              `/ai/parent/mastery?student_id=${encodeURIComponent(c.student_id)}`,
            ).catch(() => []);
            return [c.student_id, rows] as const;
          }),
        );
        setMasteryByStudent(Object.fromEntries(masteryEntries));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load parent dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activeChild = useMemo(() => {
    if (!data || data.children.length === 0) return null;
    return data.children.find((c) => c.student_id === selectedStudentId) ?? data.children[0];
  }, [data, selectedStudentId]);

  const chartData = useMemo(() => {
    if (!activeChild) return { rows: [], exams: [] };
    const bySubject = new Map<string, { subject: string; [exam: string]: string | number }>();
    const examNames = new Set<string>();

    for (const m of activeChild.recent_marks) {
      examNames.add(m.exam_name);
      const existing = bySubject.get(m.subject_name) ?? { subject: m.subject_name };
      existing[m.exam_name] = m.percentage;
      bySubject.set(m.subject_name, existing);
    }
    return {
      rows: Array.from(bySubject.values()),
      exams: Array.from(examNames),
    };
  }, [activeChild]);

  const handleAnalyzeTrajectory = async () => {
    if (!activeChild) return;
    setAnalyzing(true);
    try {
      const result = await apiRequest<ParentTrajectoryAnalysis>("/ai/parent/analyze", {
        method: "POST",
        body: JSON.stringify({ student_id: activeChild.student_id }),
      });
      setAnalysisByStudent((prev) => ({ ...prev, [activeChild.student_id]: result }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run AI trajectory analysis");
    } finally {
      setAnalyzing(false);
    }
  };

  if (loading) {
    return <div className="text-sm text-muted-foreground">Loading parent portal...</div>;
  }
  if (error || !data) {
    return <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>;
  }
  if (!activeChild) {
    return <div className="text-sm text-muted-foreground">No linked students found for this parent account.</div>;
  }

  const activeAnalysis = analysisByStudent[activeChild.student_id];
  const childContacts = contacts.filter((c) => c.student_id === activeChild.student_id);
  const activeRecipientId = recipientId && childContacts.some((c) => c.recipient_id === recipientId)
    ? recipientId
    : childContacts[0]?.recipient_id ?? "";
  const childSlots = timetableSlots.filter((s) => s.class_id === activeChild.class_id);
  const unreadNotifs = notifications.filter((n) => !n.is_read);

  const handleMarkNotifRead = async (id: string) => {
    try {
      await apiRequest(`/schools/notifications/${id}/read`, { method: "PATCH" });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch {
      // ignore
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRecipientId) return;
    setSendingMsg(true);
    try {
      await apiRequest("/academics/messages", {
        method: "POST",
        body: JSON.stringify({
          student_id: activeChild.student_id,
          recipient_id: activeRecipientId,
          subject: msgSubject,
          body: msgBody,
        }),
      });
      setMsgSubject("");
      setMsgBody("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setSendingMsg(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Automated Fee & School Alerts */}
      {unreadNotifs.length > 0 && (
        <div className="space-y-2">
          {unreadNotifs.map((n) => (
            <div
              key={n.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-foreground"
            >
              <div className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <span>
                  <strong>{n.title}:</strong> {n.message}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleMarkNotifRead(n.id)}
                className="font-semibold text-amber-600 dark:text-amber-400 underline"
              >
                Mark Read
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Child Selector */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3.5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Linked Children</p>
          <p className="text-sm font-semibold text-foreground">
            Viewing records for {activeChild.full_name}
          </p>
        </div>
        <div className="no-scrollbar touch-scroll flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:pb-0">
          {data.children.map((child) => {
            const selected = child.student_id === activeChild.student_id;
            return (
              <button
                key={child.student_id}
                type="button"
                onClick={() => setSelectedStudentId(child.student_id)}
                className={cn(
                  "shrink-0 rounded-lg border px-3.5 py-2 text-left text-xs transition-all active:scale-95",
                  selected
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-border bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <p className="font-semibold">{child.full_name}</p>
                <p className={cn("text-[11px]", selected ? "text-indigo-100" : "text-muted-foreground")}>
                  {child.class_name} • Roll #{child.roll_number}
                </p>
              </button>
            );
          })}
          <Button
            size="sm"
            variant="outline"
            className="shrink-0"
            onClick={() =>
              void downloadPdf(
                `/academics/students/${activeChild.student_id}/report-card/pdf`,
                `report-card-${activeChild.admission_number ?? activeChild.full_name}.pdf`,
              )
            }
          >
            <Download className="h-3.5 w-3.5" />
            Report Card
          </Button>
        </div>
      </div>

      {/* Desktop Section Tabs (Mobile uses iOS Bottom Tab Bar) */}
      <div className="hidden md:flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-2 shadow-sm">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "overview" as ParentTab, label: "Overview & Summary" },
            { id: "performance" as ParentTab, label: "Performance & AI Insights" },
            { id: "fees" as ParentTab, label: "Fees & Receipts" },
            { id: "timetable" as ParentTab, label: "Timetable & Teacher Chat" },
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
        <Badge variant="outline">{activeChild.class_name}</Badge>
      </div>

      {activeTab === "overview" && (
        <>
          {/* Top Summary Cards */}
          <div className="grid gap-3.5 sm:grid-cols-3">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Attendance Percentage</CardDescription>
                <CalendarCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold text-foreground">{activeChild.attendance.percentage}%</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {activeChild.attendance.present_days} present, {activeChild.attendance.late_days} late,{" "}
                  {activeChild.attendance.absent_days} absent ({activeChild.attendance.total_days} days)
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Fee Paid (AY 2025-26)</CardDescription>
                <CreditCard className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold text-foreground">
                  {formatINR(activeChild.fee_summary.total_paid_inr)}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Out of {formatINR(activeChild.fee_summary.total_charged_inr)} total billed
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Pending Fee Balance</CardDescription>
                <Receipt className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2">
                  <span className="text-3xl font-bold text-foreground">
                    {formatINR(activeChild.fee_summary.pending_balance_inr)}
                  </span>
                  <Badge variant={activeChild.fee_summary.pending_balance_inr === 0 ? "success" : "warning"}>
                    {activeChild.fee_summary.pending_balance_inr === 0 ? "Cleared" : "Due"}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {activeChild.fee_summary.last_receipt_number
                    ? `Last Receipt: ${activeChild.fee_summary.last_receipt_number}`
                    : "No receipts issued yet"}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Interactive Progress & Attendance Charts */}
          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <BarChart3 className="h-4 w-4 text-primary" />
                      {overviewChartMode === "exams" ? "Subject Exam Scores (%)" : "AI Quiz Topic Mastery (%)"}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Live assessment &amp; mastery snapshot for {activeChild.full_name}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border bg-muted/50 p-1">
                    <button
                      type="button"
                      onClick={() => setOverviewChartMode("exams")}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                        overviewChartMode === "exams" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                      )}
                    >
                      Exams
                    </button>
                    <button
                      type="button"
                      onClick={() => setOverviewChartMode("mastery")}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                        overviewChartMode === "mastery" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                      )}
                    >
                      AI Quizzes
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    {overviewChartMode === "exams" ? (
                      <BarChart data={chartData.rows} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                        <XAxis dataKey="subject" tick={CHART_TICK_STYLE} />
                        <YAxis domain={[0, 100]} tick={CHART_TICK_STYLE} />
                        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                        <Legend wrapperStyle={{ fontSize: "11px" }} />
                        {chartData.exams.map((exam, idx) => (
                          <Bar
                            key={exam}
                            dataKey={exam}
                            fill={idx === 0 ? CHART_COLORS.muted : CHART_COLORS.primary}
                            radius={[5, 5, 0, 0]}
                          />
                        ))}
                      </BarChart>
                    ) : (
                      <BarChart
                        data={(masteryByStudent[activeChild.student_id] ?? []).map((m) => ({
                          subject: m.subject_code,
                          Mastery: m.average_pct,
                          Latest: m.latest_pct,
                        }))}
                        margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                        <XAxis dataKey="subject" tick={CHART_TICK_STYLE} />
                        <YAxis domain={[0, 100]} tick={CHART_TICK_STYLE} />
                        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                        <Legend wrapperStyle={{ fontSize: "11px" }} />
                        <Bar dataKey="Mastery" name="Avg Mastery %" fill={CHART_COLORS.emerald} radius={[5, 5, 0, 0]} />
                        <Bar dataKey="Latest" name="Latest Quiz %" fill={CHART_COLORS.primary} radius={[5, 5, 0, 0]} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Attendance Distribution
                </CardTitle>
                <CardDescription className="text-xs">
                  {activeChild.attendance.total_days} recorded school days
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col items-center">
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={[
                          { name: "Present", value: activeChild.attendance.present_days, color: CHART_COLORS.emerald },
                          { name: "Late", value: activeChild.attendance.late_days, color: CHART_COLORS.amber },
                          { name: "Absent", value: activeChild.attendance.absent_days, color: CHART_COLORS.rose },
                        ]}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={45}
                        outerRadius={70}
                        paddingAngle={3}
                      >
                        <Cell fill={CHART_COLORS.emerald} />
                        <Cell fill={CHART_COLORS.amber} />
                        <Cell fill={CHART_COLORS.rose} />
                      </Pie>
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <Button size="sm" variant="outline" className="mt-1 w-full" onClick={() => setActiveTab("performance")}>
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Open AI Trajectory Analyzer
                </Button>
              </CardContent>
            </Card>
          </div>

          {/* Interactive Quick Action Cards */}
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="border-border bg-card">
              <CardHeader className="pb-2">
                <CardDescription>Gemini 2.5 Flash</CardDescription>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Academic Trajectory &amp; Charts
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-xs text-muted-foreground">
                  Review subject-wise scores and get an AI-generated home study plan for {activeChild.full_name}.
                </p>
                <Button size="sm" onClick={() => setActiveTab("performance")}>
                  View Performance &amp; AI
                </Button>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardHeader className="pb-2">
                <CardDescription>Immutable Ledger</CardDescription>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Receipt className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Fee Ledger &amp; PDF Receipts
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-xs text-muted-foreground">
                  View {activeChild.recent_fee_transactions.length} fee entries and download official PDF receipts.
                </p>
                <Button size="sm" variant="outline" onClick={() => setActiveTab("fees")}>
                  Open Fee Ledger
                </Button>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardHeader className="pb-2">
                <CardDescription>Schedule &amp; Faculty</CardDescription>
                <CardTitle className="flex items-center gap-2 text-base">
                  <MessageSquare className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  Timetable &amp; Teacher Chat
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-xs text-muted-foreground">
                  Check today&apos;s periods or send a direct message to {activeChild.full_name}&apos;s teachers.
                </p>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab("timetable")}>
                  Open Timetable &amp; Chat
                </Button>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {/* Performance Chart + AI Trajectory Analyzer */}
      {activeTab === "performance" && (
        <div className="grid gap-6 lg:grid-cols-5">
        <Card id="performance" className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-primary" />
              Subject-Wise Exam Performance (%)
            </CardTitle>
            <CardDescription>
              Trajectory comparison across published assessments for {activeChild.full_name}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData.rows} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="subject" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--card))",
                      borderColor: "hsl(var(--border))",
                      color: "hsl(var(--card-foreground))",
                      borderRadius: "0.65rem",
                      fontSize: "12px",
                    }}
                  />
                  <Legend />
                  {chartData.exams.map((exam, idx) => (
                    <Bar
                      key={exam}
                      dataKey={exam}
                      fill={idx === 0 ? "#94a3b8" : "#2563eb"}
                      radius={[6, 6, 0, 0]}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="border-primary/25 bg-card lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-primary" />
                AI Trajectory Analyzer
              </CardTitle>
              <Button size="sm" onClick={() => void handleAnalyzeTrajectory()} disabled={analyzing}>
                <TrendingUp className="h-3.5 w-3.5" />
                {analyzing ? "Analyzing..." : "Analyze"}
              </Button>
            </div>
            <CardDescription className="text-xs">
              Gemini 2.5 Flash report insights &amp; weekly home-study plan
            </CardDescription>
          </CardHeader>
          <CardContent>
            {activeAnalysis ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <Badge
                    variant={
                      activeAnalysis.overall_trajectory === "improving"
                        ? "success"
                        : activeAnalysis.overall_trajectory === "steady"
                          ? "secondary"
                          : "warning"
                    }
                    className="capitalize"
                  >
                    {activeAnalysis.overall_trajectory.replace("_", " ")} • {activeAnalysis.average_percentage}% Avg
                  </Badge>
                  <span className="text-[11px] text-muted-foreground">
                    {activeAnalysis.mode === "gemini_ai" ? "Gemini 2.5 Flash" : "Trajectory Engine"}
                  </span>
                </div>

                <MarkdownContent content={activeAnalysis.summary} compact className="text-foreground/90" />

                <div className="flex flex-wrap gap-1.5">
                  {activeAnalysis.subject_deltas.map((sd) => (
                    <span
                      key={sd.subject}
                      className="rounded-md border bg-card px-2 py-1 text-[11px] font-medium text-foreground/90"
                    >
                      {sd.subject}: {sd.latest_pct}%{" "}
                      {sd.delta_pct !== 0 && (
                        <span className={sd.delta_pct > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>
                          ({sd.delta_pct > 0 ? `+${sd.delta_pct}` : sd.delta_pct}%)
                        </span>
                      )}
                    </span>
                  ))}
                </div>

                <div>
                  <p className="font-semibold text-emerald-600 dark:text-emerald-400">Key Strengths</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                    {activeAnalysis.strengths.map((s, i) => (
                      <li key={i}>
                        <MarkdownContent content={s} compact inline />
                      </li>
                    ))}
                  </ul>
                </div>

                {activeAnalysis.focus_areas.length > 0 && (
                  <div>
                    <p className="font-semibold text-amber-600 dark:text-amber-400">Focus Areas</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                      {activeAnalysis.focus_areas.map((area, i) => (
                        <li key={i}>
                          <MarkdownContent content={area} compact inline />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div>
                  <p className="font-semibold text-primary">Action Plan for Parents</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                    {activeAnalysis.action_plan_for_parents.map((tip, i) => (
                      <li key={i}>
                        <MarkdownContent content={tip} compact inline />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-primary/25 bg-muted/30 p-4 text-center text-xs text-muted-foreground">
                Click <strong>Analyze</strong> to generate subject deltas, strengths, and a personalized study plan
                for {activeChild.full_name}.
              </div>
            )}

            {(masteryByStudent[activeChild.student_id] ?? []).length > 0 && (
              <div className="mt-4 border-t pt-3 text-xs">
                <p className="mb-2 font-semibold text-foreground">AI Practice Quiz Mastery</p>
                <div className="flex flex-wrap gap-1.5">
                  {(masteryByStudent[activeChild.student_id] ?? []).map((m) => (
                    <span key={m.subject_id} className="rounded-md border bg-muted/40 px-2 py-1 text-[11px]">
                      <strong>{m.subject_code}</strong>: {m.average_pct}% ({m.attempts_count} quiz)
                    </span>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
        </div>
      )}

      {/* Fee Ledger History */}
      {activeTab === "fees" && (
        <Card id="fees">
          <CardHeader>
            <CardTitle>Fee Ledger History</CardTitle>
            <CardDescription>
              Immutable fee demands &amp; receipts for {activeChild.full_name}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {/* Mobile stacked fee cards */}
            <div className="space-y-2.5 md:hidden">
              {activeChild.recent_fee_transactions.map((tx) => (
                <div key={tx.id} className="rounded-xl border bg-card p-3.5 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-foreground">{tx.fee_head}</p>
                      <p className="text-xs text-muted-foreground">
                        {tx.billing_period ?? "-"} • {tx.receipt_number ?? "Fee Charge"}
                      </p>
                    </div>
                    <Badge
                      variant={tx.transaction_type === "payment" ? "success" : "secondary"}
                      className="capitalize shrink-0"
                    >
                      {tx.transaction_type}
                    </Badge>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between border-t pt-2">
                    <span className="text-base font-bold text-foreground">{formatINR(tx.amount_inr)}</span>
                    {tx.transaction_type === "payment" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void downloadPdf(
                            `/fees/receipts/${tx.id}/pdf`,
                            `receipt-${tx.receipt_number ?? tx.id}.pdf`,
                          )
                        }
                      >
                        <Download className="h-3.5 w-3.5" />
                        PDF Receipt
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs uppercase text-muted-foreground">
                  <th className="py-2 pr-4">Description</th>
                  <th className="py-2 pr-4">Period</th>
                  <th className="py-2 pr-4">Type</th>
                  <th className="py-2 pr-4">Receipt / Ref</th>
                  <th className="py-2 pr-4 text-right">Amount</th>
                  <th className="py-2 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {activeChild.recent_fee_transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 pr-4 font-medium text-foreground">{tx.fee_head}</td>
                    <td className="py-2.5 pr-4 text-xs text-muted-foreground">{tx.billing_period ?? "-"}</td>
                    <td className="py-2.5 pr-4">
                      <Badge
                        variant={tx.transaction_type === "payment" ? "success" : "secondary"}
                        className="capitalize"
                      >
                        {tx.transaction_type}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-muted-foreground">
                      {tx.receipt_number ?? "Fee Charge"}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-semibold text-foreground">
                      {formatINR(tx.amount_inr)}
                    </td>
                    <td className="py-2.5 text-right">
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
      )}

      {/* Weekly Timetable & Teacher Messaging */}
      {activeTab === "timetable" && (
        <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarDays className="h-4 w-4 text-primary" />
              Weekly Class Timetable — {activeChild.full_name} ({activeChild.class_name})
            </CardTitle>
            <CardDescription>Conflict-free schedule generated via Google OR-Tools</CardDescription>
          </CardHeader>
          <CardContent>
            <TimetableGrid slots={childSlots} showTeacher />
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="h-4 w-4 text-primary" />
              Teacher Messaging
            </CardTitle>
            <CardDescription>Communicate with {activeChild.full_name}&apos;s subject teachers</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={(e) => void handleSendMessage(e)} className="space-y-2.5 rounded-lg border bg-muted/40 p-3">
              <select
                value={activeRecipientId}
                onChange={(e) => setRecipientId(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background text-foreground px-3 text-base md:h-9 md:text-xs"
              >
                {childContacts.map((c) => (
                  <option key={c.recipient_id} value={c.recipient_id}>
                    {c.recipient_name} (Teacher)
                  </option>
                ))}
              </select>
              <Input
                value={msgSubject}
                onChange={(e) => setMsgSubject(e.target.value)}
                placeholder="Subject"
                required
              />
              <Input
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                placeholder="Write a note to the teacher..."
                required
              />
              <Button type="submit" size="sm" className="w-full" disabled={sendingMsg || childContacts.length === 0}>
                {sendingMsg ? "Sending..." : "Send Message"}
              </Button>
            </form>

            <div className="max-h-56 space-y-2 overflow-y-auto">
              {messages
                .filter((m) => m.student_id === activeChild.student_id)
                .map((m) => (
                  <div key={m.id} className="rounded-lg border bg-card p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-foreground">{m.subject}</p>
                      <span className="text-[10px] capitalize text-muted-foreground">{m.sender_role}</span>
                    </div>
                    <p className="mt-1 text-muted-foreground">{m.body}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {m.sender_name} → {m.recipient_name}
                    </p>
                  </div>
                ))}
            </div>
          </CardContent>
        </Card>
        </div>
      )}
    </div>
  );
}
