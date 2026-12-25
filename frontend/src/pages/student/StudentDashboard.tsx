import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  HelpCircle,
  Lock,
  Send,
  Sparkles,
  Trophy,
  XCircle,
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
import { cn } from "@/lib/utils";
import type {
  AssignmentItem,
  QuizGenerateResponse,
  QuizSubmitResponse,
  ScopedTutorResponse,
  StudentDashboardResponse,
  SubjectMasteryItem,
  TimetableSlotItem,
} from "@/types/educore";

interface TutorChatTurn {
  question: string;
  subjectName: string;
  response: ScopedTutorResponse;
}

type StudentTab = "overview" | "ai-tutor" | "assignments" | "timetable" | "notes";

const VALID_STUDENT_TABS: StudentTab[] = ["overview", "ai-tutor", "assignments", "timetable", "notes"];

const STARTER_DOUBTS = [
  "Explain discriminant D = b² - 4ac",
  "Mirror formula sign convention",
  "SQL INNER JOIN vs LEFT JOIN",
  "Summarize key formulas from my notes",
];

export function StudentDashboard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<StudentDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const rawTab = searchParams.get("tab") as StudentTab | null;
  const activeTab: StudentTab = rawTab && VALID_STUDENT_TABS.includes(rawTab) ? rawTab : "overview";

  const setActiveTab = useCallback(
    (tab: StudentTab) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (tab === "overview") next.delete("tab");
        else next.set("tab", tab);
        return next;
      });
    },
    [setSearchParams],
  );

  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [chatHistory, setChatHistory] = useState<TutorChatTurn[]>([]);
  const [tutorError, setTutorError] = useState<string | null>(null);

  const [tutorMode, setTutorMode] = useState<"ask" | "quiz">("ask");
  const [quizTopic, setQuizTopic] = useState("");
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [activeQuiz, setActiveQuiz] = useState<QuizGenerateResponse | null>(null);
  const [quizSelections, setQuizSelections] = useState<Record<string, number>>({});
  const [submittingQuiz, setSubmittingQuiz] = useState(false);
  const [quizResult, setQuizResult] = useState<QuizSubmitResponse | null>(null);
  const [mastery, setMastery] = useState<SubjectMasteryItem[]>([]);
  const [studentChartMode, setStudentChartMode] = useState<"marks" | "mastery">("marks");

  const [timetableSlots, setTimetableSlots] = useState<TimetableSlotItem[]>([]);
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [submissionDrafts, setSubmissionDrafts] = useState<Record<string, string>>({});
  const [submittingAsgId, setSubmittingAsgId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, tt, asgs, masteryRows] = await Promise.all([
        apiRequest<StudentDashboardResponse>("/academics/student-dashboard"),
        apiRequest<TimetableSlotItem[]>("/schools/timetable"),
        apiRequest<AssignmentItem[]>("/academics/assignments"),
        apiRequest<SubjectMasteryItem[]>("/ai/tutor/mastery").catch(() => []),
      ]);
      setData(res);
      setTimetableSlots(tt);
      setAssignments(asgs);
      setMastery(masteryRows);
      if (res.subjects.length > 0) {
        setSelectedSubjectId((prev) => prev || String(res.subjects[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load student dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSubmitAssignment = async (assignmentId: string) => {
    const text = (submissionDrafts[assignmentId] || "").trim();
    if (!text) return;
    setSubmittingAsgId(assignmentId);
    try {
      await apiRequest(`/academics/assignments/${assignmentId}/submit`, {
        method: "POST",
        body: JSON.stringify({ submission_text: text }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit assignment");
    } finally {
      setSubmittingAsgId(null);
    }
  };

  const submitTutorQuestion = async (qText: string) => {
    if (!selectedSubjectId || !qText.trim() || !data || asking) return;
    setAsking(true);
    setTutorError(null);
    const cleaned = qText.trim();
    const subjectName =
      data.subjects.find((s) => String(s.id) === selectedSubjectId)?.name ?? "Subject";
    try {
      const reply = await apiRequest<ScopedTutorResponse>("/ai/tutor/ask", {
        method: "POST",
        body: JSON.stringify({
          subject_id: selectedSubjectId,
          question: cleaned,
        }),
      });
      setChatHistory((prev) => [{ question: cleaned, subjectName, response: reply }, ...prev]);
      setQuestion("");
    } catch (err) {
      setTutorError(err instanceof Error ? err.message : "Failed to query scoped AI tutor");
    } finally {
      setAsking(false);
    }
  };

  const handleAskTutor = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitTutorQuestion(question);
  };

  const handleGenerateQuiz = async () => {
    if (!selectedSubjectId || generatingQuiz) return;
    setGeneratingQuiz(true);
    setTutorError(null);
    setQuizResult(null);
    setQuizSelections({});
    try {
      const quiz = await apiRequest<QuizGenerateResponse>("/ai/tutor/quiz", {
        method: "POST",
        body: JSON.stringify({
          subject_id: selectedSubjectId,
          topic: quizTopic.trim() || null,
          num_questions: 5,
        }),
      });
      setActiveQuiz(quiz);
    } catch (err) {
      setTutorError(err instanceof Error ? err.message : "Failed to generate practice quiz");
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!activeQuiz || submittingQuiz) return;
    setSubmittingQuiz(true);
    setTutorError(null);
    try {
      const res = await apiRequest<QuizSubmitResponse>("/ai/tutor/quiz/submit", {
        method: "POST",
        body: JSON.stringify({
          subject_id: activeQuiz.subject_id,
          topic: activeQuiz.topic,
          answers: activeQuiz.questions.map((q) => ({
            question_id: q.id,
            selected_index: quizSelections[q.id] ?? 0,
            correct_index: q.correct_index,
            explanation: q.explanation,
            topic: q.topic,
          })),
        }),
      });
      setQuizResult(res);
      const refreshedMastery = await apiRequest<SubjectMasteryItem[]>("/ai/tutor/mastery").catch(() => mastery);
      setMastery(refreshedMastery);
    } catch (err) {
      setTutorError(err instanceof Error ? err.message : "Failed to submit quiz");
    } finally {
      setSubmittingQuiz(false);
    }
  };

  if (loading) {
    return <div className="text-sm text-muted-foreground">Loading student learning hub...</div>;
  }
  if (error || !data) {
    return <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>;
  }

  return (
    <div className="space-y-6">
      {/* Mobile Compact Quick Pills (includes Notes which is beyond the 4-slot bottom bar) */}
      <div className="no-scrollbar touch-scroll flex items-center gap-1.5 overflow-x-auto pb-1 md:hidden">
        {[
          { id: "overview" as StudentTab, label: "Overview" },
          { id: "ai-tutor" as StudentTab, label: "AI Tutor" },
          { id: "assignments" as StudentTab, label: `Tasks (${assignments.length})` },
          { id: "timetable" as StudentTab, label: "Timetable" },
          { id: "notes" as StudentTab, label: `Notes (${data.recent_notes.length})` },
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
            { id: "overview" as StudentTab, label: "Overview & Subjects" },
            { id: "ai-tutor" as StudentTab, label: "Scoped AI Tutor" },
            { id: "assignments" as StudentTab, label: "Assignments" },
            { id: "timetable" as StudentTab, label: "Class Timetable" },
            { id: "notes" as StudentTab, label: "Class Notes Vault" },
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
        <Badge variant="outline">{data.class_name}</Badge>
      </div>

      {activeTab === "overview" && (
        <>
          {/* Header Banner */}
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="md:col-span-2">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-xl">{data.student.full_name}</CardTitle>
                    <CardDescription>
                      {data.class_name} • Roll #{data.roll_number} • Adm{" "}
                      {data.student.admission_number ?? "N/A"}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">Active Enrollment</Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void downloadPdf(
                          `/academics/students/${data.student.user_id}/report-card/pdf`,
                          `report-card-${data.student.admission_number ?? data.student.user_id}.pdf`,
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      Report Card PDF
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {data.recent_marks.slice(0, 4).map((m) => (
                  <div key={m.id} className="rounded-lg border bg-muted/40 px-3 py-2 text-xs">
                    <p className="font-semibold text-foreground">
                      {m.subject_code}: {m.marks_obtained}/{m.max_marks}
                    </p>
                    <p className="text-muted-foreground">
                      {m.exam_name} ({m.grade ?? "-"})
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Attendance Summary</CardDescription>
                <CalendarCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold text-foreground">{data.attendance.percentage}%</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {data.attendance.present_days} present • {data.attendance.late_days} late •{" "}
                  {data.attendance.absent_days} absent
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Interactive Student Progress & Attendance Analytics */}
          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <BarChart3 className="h-4 w-4 text-primary" />
                      {studentChartMode === "marks" ? "Exam Performance (%)" : "AI Quiz Mastery (%)"}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Interactive academic &amp; practice mastery progress
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border bg-muted/50 p-1">
                    <button
                      type="button"
                      onClick={() => setStudentChartMode("marks")}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                        studentChartMode === "marks" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                      )}
                    >
                      Exams
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudentChartMode("mastery")}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                        studentChartMode === "mastery" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                      )}
                    >
                      Quiz Mastery
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    {studentChartMode === "marks" ? (
                      <BarChart
                        data={data.recent_marks.map((m) => ({
                          subject: `${m.subject_code} (${m.exam_name.split(" ")[0]})`,
                          Score: m.percentage,
                        }))}
                        margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                        <XAxis dataKey="subject" tick={CHART_TICK_STYLE} />
                        <YAxis domain={[0, 100]} tick={CHART_TICK_STYLE} />
                        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                        <Bar dataKey="Score" name="Score %" fill={CHART_COLORS.primary} radius={[6, 6, 0, 0]} />
                      </BarChart>
                    ) : (
                      <BarChart
                        data={mastery.map((m) => ({
                          subject: m.subject_code,
                          Average: m.average_pct,
                          Latest: m.latest_pct,
                        }))}
                        margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                        <XAxis dataKey="subject" tick={CHART_TICK_STYLE} />
                        <YAxis domain={[0, 100]} tick={CHART_TICK_STYLE} />
                        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                        <Legend wrapperStyle={{ fontSize: "11px" }} />
                        <Bar dataKey="Average" name="Avg Mastery %" fill={CHART_COLORS.emerald} radius={[5, 5, 0, 0]} />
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
                  <Trophy className="h-4 w-4 text-primary" />
                  Attendance &amp; Notes Coverage
                </CardTitle>
                <CardDescription className="text-xs">
                  {data.attendance.present_days} present out of {data.attendance.total_days} days
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col items-center">
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={[
                          { name: "Present", value: data.attendance.present_days },
                          { name: "Late", value: data.attendance.late_days },
                          { name: "Absent", value: data.attendance.absent_days },
                        ]}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={42}
                        outerRadius={66}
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
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-1 w-full"
                  onClick={() => {
                    setTutorMode("quiz");
                    setActiveTab("ai-tutor");
                  }}
                >
                  <HelpCircle className="h-3.5 w-3.5 text-primary" />
                  Take 5-Q Practice Quiz
                </Button>
              </CardContent>
            </Card>
          </div>

          {/* Quick Launch Cards */}
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="border-border bg-card">
              <CardHeader className="pb-2">
                <CardDescription>Syllabus-Locked RAG</CardDescription>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Scoped AI Doubt-Solver
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-xs text-muted-foreground">
                  Ask doubts grounded in {data.ai_tutor_scope.indexed_notes_count} indexed class notes.
                </p>
                <Button size="sm" onClick={() => setActiveTab("ai-tutor")}>
                  Ask AI Tutor
                </Button>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardHeader className="pb-2">
                <CardDescription>Homework</CardDescription>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ClipboardList className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Assignments ({assignments.length})
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-xs text-muted-foreground">
                  {assignments.filter((a) => !a.my_submission_status).length} pending homework submission(s).
                </p>
                <Button size="sm" variant="outline" onClick={() => setActiveTab("assignments")}>
                  View Assignments
                </Button>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardHeader className="pb-2">
                <CardDescription>Study Vault</CardDescription>
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileText className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  Class Notes ({data.recent_notes.length})
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-xs text-muted-foreground">
                  Browse indexed PDFs &amp; chapter summaries uploaded by your teachers.
                </p>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab("notes")}>
                  Browse Notes Vault
                </Button>
              </CardContent>
            </Card>
          </div>

          {/* Enrolled Subjects Grid */}
          <section id="subjects" className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">Enrolled Subjects</h2>
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {data.subjects.map((sub) => (
                <Card
                  key={String(sub.id)}
                  className="cursor-pointer transition-all hover:border-primary/40 active:scale-[0.99]"
                  onClick={() => {
                    setSelectedSubjectId(String(sub.id));
                    setActiveTab("ai-tutor");
                  }}
                >
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <Badge variant="secondary">{sub.code}</Badge>
                      <BookOpen className="h-4 w-4 text-primary" />
                    </div>
                    <CardTitle className="pt-2 text-base">{sub.name}</CardTitle>
                    <CardDescription className="text-xs">Faculty: {sub.teacher_name}</CardDescription>
                  </CardHeader>
                  <CardContent className="flex items-center justify-between">
                    <p className="text-xs font-medium text-muted-foreground">
                      {sub.notes_count} indexed study note{Number(sub.notes_count) === 1 ? "" : "s"}
                    </p>
                    <span className="text-[11px] font-semibold text-primary">Ask AI →</span>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        </>
      )}

      {/* Scoped Study Notes List */}
      {activeTab === "notes" && (
        <Card id="notes">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-primary" />
              Class Notes Vault
            </CardTitle>
            <CardDescription>Scoped strictly to {data.class_name} syllabus</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {data.recent_notes.map((note) => (
              <div key={note.id} className="flex flex-col justify-between rounded-xl border bg-muted/40 p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{note.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {note.subject_name} • {note.chapter ?? "Notes"} • By{" "}
                        {note.uploaded_by_name ?? "Teacher"}
                      </p>
                    </div>
                    <Badge variant={note.is_indexed ? "success" : "secondary"} className="shrink-0">
                      {note.is_indexed ? "RAG Indexed" : "Pending"}
                    </Badge>
                  </div>
                  {note.description && (
                    <MarkdownContent content={note.description} compact className="mt-2 text-muted-foreground" />
                  )}
                </div>
                <div className="mt-3 flex justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const matched = data.subjects.find((s) => s.name === note.subject_name);
                      if (matched) setSelectedSubjectId(String(matched.id));
                      setActiveTab("ai-tutor");
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    Ask AI Tutor
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Scoped AI Doubt-Solver */}
      {activeTab === "ai-tutor" && (
        <Card id="ai-tutor" className="border-primary/25 bg-card">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-primary" />
                Scoped AI Tutor &amp; Practice Quiz
              </CardTitle>
              <div className="flex items-center gap-1 rounded-lg border bg-muted/50 p-1">
                <button
                  type="button"
                  onClick={() => setTutorMode("ask")}
                  className={cn(
                    "rounded-md px-3 py-1 text-xs font-semibold transition-colors",
                    tutorMode === "ask" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                  )}
                >
                  Ask Doubt
                </button>
                <button
                  type="button"
                  onClick={() => setTutorMode("quiz")}
                  className={cn(
                    "flex items-center gap-1 rounded-md px-3 py-1 text-xs font-semibold transition-colors",
                    tutorMode === "quiz" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                  )}
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  Practice Quiz
                </button>
              </div>
            </div>
            <CardDescription className="text-xs">
              Vector search &amp; MCQs strictly scoped to your class &amp; subject (
              <span className="font-mono">school_id + class_id + subject_id</span>).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-primary/25 bg-card px-3 py-2 text-xs text-foreground/90">
              <Lock className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span>
                Syllabus lock: <strong>{data.class_name}</strong> ({data.ai_tutor_scope.indexed_notes_count} indexed
                notes)
              </span>
            </div>

            {tutorMode === "ask" ? (
              <>
                {/* 1-Tap Mobile Starter Chips */}
                <div className="no-scrollbar touch-scroll flex items-center gap-2 overflow-x-auto pb-1">
                  {STARTER_DOUBTS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={asking}
                      onClick={() => void submitTutorQuestion(chip)}
                      className="shrink-0 rounded-full border border-primary/25 bg-card px-3 py-1.5 text-xs font-medium text-primary shadow-sm transition-all hover:bg-primary/10 active:scale-95 disabled:opacity-50"
                    >
                      {chip}
                    </button>
                  ))}
                </div>

                <form onSubmit={(e) => void handleAskTutor(e)} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-foreground/90" htmlFor="subject-select">
                        Subject Scope
                      </label>
                      <select
                        id="subject-select"
                        value={selectedSubjectId}
                        onChange={(e) => setSelectedSubjectId(e.target.value)}
                        className="h-10 w-full rounded-md border border-input bg-background text-foreground px-3 text-base focus:outline-none focus:ring-2 focus:ring-ring md:h-9 md:text-sm"
                      >
                        {data.subjects.map((s) => (
                          <option key={String(s.id)} value={String(s.id)}>
                            {s.name} ({s.code})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-foreground/90" htmlFor="doubt-input">
                        Ask a syllabus question
                      </label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                          id="doubt-input"
                          value={question}
                          onChange={(e) => setQuestion(e.target.value)}
                          placeholder="e.g., How does discriminant D determine roots?"
                          className="bg-card"
                        />
                        <Button type="submit" className="w-full sm:w-auto" disabled={asking || !question.trim()}>
                          <Send className="h-4 w-4" />
                          {asking ? "Thinking..." : "Ask"}
                        </Button>
                      </div>
                    </div>
                  </div>
                </form>
              </>
            ) : (
              <div className="space-y-4">
                {mastery.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Trophy className="h-3.5 w-3.5 text-primary" />
                      My Topic Mastery
                    </p>
                    <div className="no-scrollbar touch-scroll flex gap-2 overflow-x-auto pb-1">
                      {mastery.map((m) => (
                        <div key={m.subject_id} className="shrink-0 rounded-lg border bg-muted/40 px-3 py-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-foreground">{m.subject_code}</span>
                            <Badge variant={m.average_pct >= 80 ? "success" : "warning"}>{m.average_pct}%</Badge>
                          </div>
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            {m.attempts_count} quiz(zes) • {m.latest_topic}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground/90">Subject</label>
                    <select
                      value={selectedSubjectId}
                      onChange={(e) => setSelectedSubjectId(e.target.value)}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-base text-foreground md:h-9 md:text-sm"
                    >
                      {data.subjects.map((s) => (
                        <option key={String(s.id)} value={String(s.id)}>
                          {s.name} ({s.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-foreground/90">Focus Topic (Optional)</label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        value={quizTopic}
                        onChange={(e) => setQuizTopic(e.target.value)}
                        placeholder="e.g., Discriminant, Optics, SQL Joins"
                      />
                      <Button
                        type="button"
                        className="w-full sm:w-auto shrink-0"
                        disabled={generatingQuiz || !selectedSubjectId}
                        onClick={() => void handleGenerateQuiz()}
                      >
                        <Sparkles className="h-4 w-4" />
                        {generatingQuiz ? "Generating..." : "Generate 5-Q Quiz"}
                      </Button>
                    </div>
                  </div>
                </div>

                {activeQuiz && (
                  <div className="space-y-3 border-t pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          {activeQuiz.subject_name}: {activeQuiz.topic}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {activeQuiz.questions.length} syllabus-grounded questions
                        </p>
                      </div>
                      {quizResult && (
                        <Badge variant={quizResult.percentage >= 80 ? "success" : "warning"}>
                          Score: {quizResult.score}/{quizResult.total_questions} ({quizResult.percentage}%)
                        </Badge>
                      )}
                    </div>

                    <div className="space-y-3">
                      {activeQuiz.questions.map((q, qIdx) => {
                        const chosen = quizSelections[q.id];
                        const resItem = quizResult?.results.find((r) => r.question_id === q.id);
                        return (
                          <div key={q.id} className="space-y-2 rounded-xl border bg-muted/30 p-3.5 text-xs">
                            <div className="flex items-start gap-1.5 font-semibold text-foreground">
                              <span className="shrink-0">Q{qIdx + 1}.</span>
                              <MarkdownContent content={q.question} compact className="min-w-0 flex-1" />
                            </div>
                            <div className="grid gap-2 sm:grid-cols-2">
                              {q.options.map((opt, optIdx) => {
                                const isChosen = chosen === optIdx;
                                const isCorrectOpt = resItem && optIdx === q.correct_index;
                                const isWrongChosen = resItem && isChosen && !resItem.is_correct;
                                return (
                                  <button
                                    key={optIdx}
                                    type="button"
                                    disabled={Boolean(quizResult)}
                                    onClick={() =>
                                      setQuizSelections((prev) => ({ ...prev, [q.id]: optIdx }))
                                    }
                                    className={cn(
                                      "flex min-h-[40px] items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-all active:scale-[0.99]",
                                      isCorrectOpt
                                        ? "border-emerald-500 bg-emerald-500/15 font-semibold text-emerald-700 dark:text-emerald-300"
                                        : isWrongChosen
                                          ? "border-destructive bg-destructive/15 text-destructive"
                                          : isChosen
                                            ? "border-primary bg-primary/15 font-semibold text-primary"
                                            : "border-border bg-card text-foreground hover:bg-muted",
                                    )}
                                  >
                                    <MarkdownContent content={opt} compact inline />
                                    {isCorrectOpt && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                                    {isWrongChosen && <XCircle className="h-3.5 w-3.5 shrink-0" />}
                                  </button>
                                );
                              })}
                            </div>
                            {resItem && (
                              <div className="rounded-md bg-card px-2.5 py-2 text-[11px] text-muted-foreground">
                                <span className="font-semibold text-foreground">Explanation: </span>
                                <MarkdownContent content={q.explanation} compact inline />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {!quizResult && (
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          className="w-full sm:w-auto"
                          disabled={
                            submittingQuiz ||
                            Object.keys(quizSelections).length < activeQuiz.questions.length
                          }
                          onClick={() => void handleSubmitQuiz()}
                        >
                          {submittingQuiz ? "Grading Quiz..." : "Submit Quiz Answers"}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {tutorError && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                {tutorError}
              </div>
            )}

            <div className="space-y-3">
              {chatHistory.map((turn, idx) => (
                <div key={idx} className="space-y-2.5 rounded-xl border bg-card p-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-primary">
                      {turn.subjectName} — “{turn.question}”
                    </p>
                    <Badge variant={turn.response.status === "gemini_rag" ? "success" : "secondary"}>
                      {turn.response.status === "gemini_rag" ? "Gemini 2.5 Flash" : "Scoped Local RAG"}
                    </Badge>
                  </div>
                  <MarkdownContent content={turn.response.answer} className="text-foreground" />
                  {turn.response.citations.length > 0 && (
                    <div className="border-t pt-2.5">
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Retrieved Syllabus Chunks
                      </p>
                      <div className="space-y-1.5">
                        {turn.response.citations.slice(0, 2).map((cit, cIdx) => (
                          <div key={cIdx} className="rounded-md border bg-muted/40 p-2 text-xs">
                            <div className="flex items-center justify-between gap-2 font-medium text-foreground/90">
                              <span>
                                {cit.title} {cit.chapter ? `(${cit.chapter})` : ""}
                              </span>
                              <span className="font-mono text-[11px] text-primary">
                                sim {cit.similarity.toFixed(2)}
                              </span>
                            </div>
                            <div className="mt-1 line-clamp-2">
                              <MarkdownContent content={cit.excerpt} compact className="text-[11px] text-muted-foreground" />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Assignments */}
      {activeTab === "assignments" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardList className="h-4 w-4 text-primary" />
              Assignments ({assignments.length})
            </CardTitle>
            <CardDescription>Submit homework directly to your subject teacher</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {assignments.map((a) => (
              <div key={a.id} className="space-y-2.5 rounded-xl border bg-muted/40 p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-foreground">{a.title}</p>
                    <p className="text-muted-foreground">
                      {a.subject_name} • Due {a.due_date} • {a.max_marks}M
                    </p>
                  </div>
                  <Badge variant={a.my_submission_status ? "success" : "warning"} className="capitalize shrink-0">
                    {a.my_submission_status ?? "Pending"}
                  </Badge>
                </div>
                <p className="text-muted-foreground">{a.instructions}</p>
                {a.my_submission_text ? (
                  <div className="space-y-1.5 rounded-lg border bg-card p-2.5 text-foreground/90">
                    <p>
                      <strong>Submitted:</strong> {a.my_submission_text}
                    </p>
                    {a.my_marks_awarded !== null && a.my_marks_awarded !== undefined && (
                      <div className="rounded bg-emerald-500/10 px-2 py-1.5 text-emerald-700 dark:text-emerald-300">
                        <span className="font-semibold">
                          Graded: {a.my_marks_awarded}/{a.max_marks}
                        </span>
                        {a.my_teacher_feedback ? (
                          <span className="ml-1">
                            — <MarkdownContent content={a.my_teacher_feedback} compact inline />
                          </span>
                        ) : null}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      value={submissionDrafts[a.id] ?? ""}
                      onChange={(e) =>
                        setSubmissionDrafts((prev) => ({ ...prev, [a.id]: e.target.value }))
                      }
                      placeholder="Enter your answer or notes..."
                      className="bg-card"
                    />
                    <Button
                      size="sm"
                      className="w-full sm:w-auto"
                      disabled={submittingAsgId === a.id || !(submissionDrafts[a.id] || "").trim()}
                      onClick={() => void handleSubmitAssignment(a.id)}
                    >
                      {submittingAsgId === a.id ? "..." : "Submit"}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Weekly Timetable */}
      {activeTab === "timetable" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarDays className="h-4 w-4 text-primary" />
              My Weekly Class Timetable ({data.class_name})
            </CardTitle>
            <CardDescription>Conflict-free schedule generated via Google OR-Tools</CardDescription>
          </CardHeader>
          <CardContent>
            <TimetableGrid slots={timetableSlots} showTeacher />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
