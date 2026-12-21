import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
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
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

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
  const [analyzing, setAnalyzing] = useState(false);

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
        setSelectedStudentId((prev) => prev || dash.children[0].student_id);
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
    return <div className="text-sm text-slate-500">Loading parent portal...</div>;
  }
  if (error || !data) {
    return <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>;
  }
  if (!activeChild) {
    return <div className="text-sm text-slate-500">No linked students found for this parent account.</div>;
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
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950"
            >
              <div className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-amber-700" />
                <span>
                  <strong>{n.title}:</strong> {n.message}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleMarkNotifRead(n.id)}
                className="font-semibold text-amber-900 underline"
              >
                Mark Read
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Child Selector */}
      <div className="flex flex-col gap-3 rounded-xl border bg-white p-3.5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Linked Children</p>
          <p className="text-sm font-semibold text-slate-900">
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
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
                )}
              >
                <p className="font-semibold">{child.full_name}</p>
                <p className={cn("text-[11px]", selected ? "text-indigo-100" : "text-slate-500")}>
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
      <div className="hidden md:flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-2 shadow-sm">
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
                  : "text-slate-600 hover:bg-slate-100",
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
                <CalendarCheck className="h-4 w-4 text-emerald-600" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold text-slate-900">{activeChild.attendance.percentage}%</div>
                <p className="mt-1 text-xs text-slate-500">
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
                <div className="text-3xl font-bold text-slate-900">
                  {formatINR(activeChild.fee_summary.total_paid_inr)}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Out of {formatINR(activeChild.fee_summary.total_charged_inr)} total billed
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Pending Fee Balance</CardDescription>
                <Receipt className="h-4 w-4 text-amber-600" />
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-2">
                  <span className="text-3xl font-bold text-slate-900">
                    {formatINR(activeChild.fee_summary.pending_balance_inr)}
                  </span>
                  <Badge variant={activeChild.fee_summary.pending_balance_inr === 0 ? "success" : "warning"}>
                    {activeChild.fee_summary.pending_balance_inr === 0 ? "Cleared" : "Due"}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {activeChild.fee_summary.last_receipt_number
                    ? `Last Receipt: ${activeChild.fee_summary.last_receipt_number}`
                    : "No receipts issued yet"}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Interactive Quick Action Cards */}
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="border-indigo-100 bg-gradient-to-br from-white to-indigo-50/40">
              <CardHeader className="pb-2">
                <CardDescription>Gemini 2.5 Flash</CardDescription>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Academic Trajectory &amp; Charts
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-xs text-slate-600">
                  Review subject-wise scores and get an AI-generated home study plan for {activeChild.full_name}.
                </p>
                <Button size="sm" onClick={() => setActiveTab("performance")}>
                  View Performance &amp; AI
                </Button>
              </CardContent>
            </Card>

            <Card className="border-emerald-100 bg-gradient-to-br from-white to-emerald-50/40">
              <CardHeader className="pb-2">
                <CardDescription>Immutable Ledger</CardDescription>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Receipt className="h-4 w-4 text-emerald-600" />
                  Fee Ledger &amp; PDF Receipts
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-xs text-slate-600">
                  View {activeChild.recent_fee_transactions.length} fee entries and download official PDF receipts.
                </p>
                <Button size="sm" variant="outline" onClick={() => setActiveTab("fees")}>
                  Open Fee Ledger
                </Button>
              </CardContent>
            </Card>

            <Card className="border-amber-100 bg-gradient-to-br from-white to-amber-50/40">
              <CardHeader className="pb-2">
                <CardDescription>Schedule &amp; Faculty</CardDescription>
                <CardTitle className="flex items-center gap-2 text-base">
                  <MessageSquare className="h-4 w-4 text-amber-600" />
                  Timetable &amp; Teacher Chat
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-xs text-slate-600">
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="subject" tick={{ fontSize: 12 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                  <Tooltip />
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

        <Card className="border-indigo-200 bg-gradient-to-b from-indigo-50/50 to-white lg:col-span-2">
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
                  <span className="text-[11px] text-slate-400">
                    {activeAnalysis.mode === "gemini_ai" ? "Gemini 2.5 Flash" : "Trajectory Engine"}
                  </span>
                </div>

                <p className="leading-relaxed text-slate-700">{activeAnalysis.summary}</p>

                <div className="flex flex-wrap gap-1.5">
                  {activeAnalysis.subject_deltas.map((sd) => (
                    <span
                      key={sd.subject}
                      className="rounded-md border bg-white px-2 py-1 text-[11px] font-medium text-slate-700"
                    >
                      {sd.subject}: {sd.latest_pct}%{" "}
                      {sd.delta_pct !== 0 && (
                        <span className={sd.delta_pct > 0 ? "text-emerald-600" : "text-red-600"}>
                          ({sd.delta_pct > 0 ? `+${sd.delta_pct}` : sd.delta_pct}%)
                        </span>
                      )}
                    </span>
                  ))}
                </div>

                <div>
                  <p className="font-semibold text-emerald-800">Key Strengths</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600">
                    {activeAnalysis.strengths.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <p className="font-semibold text-indigo-900">Action Plan for Parents</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600">
                    {activeAnalysis.action_plan_for_parents.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-indigo-200 bg-white p-4 text-center text-xs text-slate-500">
                Click <strong>Analyze</strong> to generate subject deltas, strengths, and a personalized study plan
                for {activeChild.full_name}.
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
                <div key={tx.id} className="rounded-xl border bg-white p-3.5 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">{tx.fee_head}</p>
                      <p className="text-xs text-slate-500">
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
                    <span className="text-base font-bold text-slate-900">{formatINR(tx.amount_inr)}</span>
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
                <tr className="border-b text-xs uppercase text-slate-500">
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
                    <td className="py-2.5 pr-4 font-medium text-slate-900">{tx.fee_head}</td>
                    <td className="py-2.5 pr-4 text-xs text-slate-500">{tx.billing_period ?? "-"}</td>
                    <td className="py-2.5 pr-4">
                      <Badge
                        variant={tx.transaction_type === "payment" ? "success" : "secondary"}
                        className="capitalize"
                      >
                        {tx.transaction_type}
                      </Badge>
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-slate-500">
                      {tx.receipt_number ?? "Fee Charge"}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-semibold text-slate-900">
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
                        <span className="text-xs text-slate-400">-</span>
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
            <form onSubmit={(e) => void handleSendMessage(e)} className="space-y-2.5 rounded-lg border bg-slate-50 p-3">
              <select
                value={activeRecipientId}
                onChange={(e) => setRecipientId(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-white px-3 text-base md:h-9 md:text-xs"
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
                  <div key={m.id} className="rounded-lg border bg-white p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-slate-900">{m.subject}</p>
                      <span className="text-[10px] capitalize text-slate-400">{m.sender_role}</span>
                    </div>
                    <p className="mt-1 text-slate-600">{m.body}</p>
                    <p className="mt-1 text-[10px] text-slate-400">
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
