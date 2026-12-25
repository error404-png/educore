import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  Camera,
  CheckCircle2,
  ClipboardEdit,
  Download,
  FileText,
  IndianRupee,
  PlusCircle,
  Sparkles,
  Upload,
  Users,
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

import { CHART_COLORS, CHART_GRID_COLOR, CHART_TICK_STYLE, CHART_TOOLTIP_STYLE } from "@/components/charts/chartTheme";
import { MarkdownContent } from "@/components/MarkdownContent";
import { TimetableGrid } from "@/components/TimetableGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiRequest, downloadPdf, downloadPostPdf, uploadFormData } from "@/lib/api";
import { cn, formatINR, formatMonthYear } from "@/lib/utils";
import type {
  AiGradeSuggestion,
  AssignmentItem,
  AssignmentSubmissionItem,
  AttendanceStatusType,
  ClassStudentRow,
  ExamOption,
  LeaveType,
  MarkEntryRow,
  MessageItem,
  MessagingContact,
  PayrollRecordItem,
  QuestionPaperResponse,
  StudyNoteItem,
  TeacherDashboardResponse,
  TimetableSlotItem,
} from "@/types/educore";

type TeacherTab = "overview" | "attendance" | "marks" | "notes" | "ai-paper" | "comms" | "payroll";

const VALID_TEACHER_TABS: TeacherTab[] = [
  "overview",
  "attendance",
  "marks",
  "notes",
  "ai-paper",
  "comms",
  "payroll",
];

function computeCbseGradePreview(obtained: number | null | undefined, maxMarks: number): string {
  if (obtained === null || obtained === undefined || Number.isNaN(obtained) || maxMarks <= 0) return "-";
  const pct = (obtained / maxMarks) * 100;
  if (pct >= 91) return "A1";
  if (pct >= 81) return "A2";
  if (pct >= 71) return "B1";
  if (pct >= 61) return "B2";
  if (pct >= 51) return "C1";
  if (pct >= 41) return "C2";
  if (pct >= 33) return "D";
  return "E";
}

export function TeacherDashboard() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<TeacherDashboardResponse | null>(null);
  const [payrollHistory, setPayrollHistory] = useState<PayrollRecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [teacherChartMode, setTeacherChartMode] = useState<"roster" | "content">("roster");

  const rawTab = searchParams.get("tab") as TeacherTab | null;
  const activeTab: TeacherTab = rawTab && VALID_TEACHER_TABS.includes(rawTab) ? rawTab : "overview";

  const setActiveTab = useCallback(
    (tab: TeacherTab) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (tab === "overview") next.delete("tab");
        else next.set("tab", tab);
        return next;
      });
    },
    [setSearchParams],
  );

  // Attendance state
  const [attClassId, setAttClassId] = useState("");
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attRows, setAttRows] = useState<ClassStudentRow[]>([]);
  const [savingAtt, setSavingAtt] = useState(false);

  // Marks state
  const [markAssignmentKey, setMarkAssignmentKey] = useState("");
  const [exams, setExams] = useState<ExamOption[]>([]);
  const [selectedExamId, setSelectedExamId] = useState("");
  const [markRows, setMarkRows] = useState<MarkEntryRow[]>([]);
  const [savingMarks, setSavingMarks] = useState(false);

  // Leave request form state
  const [leaveType, setLeaveType] = useState<LeaveType>("casual");
  const [leaveStart, setLeaveStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveEnd, setLeaveEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveReason, setLeaveReason] = useState("");
  const [submittingLeave, setSubmittingLeave] = useState(false);

  // Study Notes Upload & RAG Indexing state
  const [scopedNotes, setScopedNotes] = useState<StudyNoteItem[]>([]);
  const [noteAssignmentKey, setNoteAssignmentKey] = useState("");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteChapter, setNoteChapter] = useState("");
  const [noteText, setNoteText] = useState("");
  const [noteFile, setNoteFile] = useState<File | null>(null);
  const [uploadingNote, setUploadingNote] = useState(false);
  const [extractingOcr, setExtractingOcr] = useState(false);

  // Assignment Submissions & AI Grading state
  const [expandedAsgId, setExpandedAsgId] = useState<string | null>(null);
  const [submissionsByAsg, setSubmissionsByAsg] = useState<Record<string, AssignmentSubmissionItem[]>>({});
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, { marks: string; feedback: string }>>({});
  const [suggestingSubId, setSuggestingSubId] = useState<string | null>(null);
  const [savingSubId, setSavingSubId] = useState<string | null>(null);

  // AI Question Paper Generator state
  const [paperAssignmentKey, setPaperAssignmentKey] = useState("");
  const [paperTitle, setPaperTitle] = useState("Term 1 Practice Assessment");
  const [paperTopics, setPaperTopics] = useState("");
  const [paperMarks, setPaperMarks] = useState(40);
  const [paperDifficulty, setPaperDifficulty] = useState<"easy" | "balanced" | "challenging">("balanced");
  const [includeAnswerKey, setIncludeAnswerKey] = useState(true);
  const [generatingPaper, setGeneratingPaper] = useState(false);
  const [generatedPaper, setGeneratedPaper] = useState<QuestionPaperResponse | null>(null);

  // Phase 4: Timetable, Assignments, Messaging
  const [timetableSlots, setTimetableSlots] = useState<TimetableSlotItem[]>([]);
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [asgAssignmentKey, setAsgAssignmentKey] = useState("");
  const [asgTitle, setAsgTitle] = useState("");
  const [asgInstructions, setAsgInstructions] = useState("");
  const [asgDueDate, setAsgDueDate] = useState(() => new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10));
  const [creatingAsg, setCreatingAsg] = useState(false);

  const [contacts, setContacts] = useState<MessagingContact[]>([]);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [msgContactKey, setMsgContactKey] = useState("");
  const [msgSubject, setMsgSubject] = useState("");
  const [msgBody, setMsgBody] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dash, records, notesList, tt, asgs, msgContacts, msgList] = await Promise.all([
        apiRequest<TeacherDashboardResponse>("/academics/teacher-dashboard"),
        apiRequest<PayrollRecordItem[]>("/payroll/records"),
        apiRequest<StudyNoteItem[]>("/academics/notes"),
        apiRequest<TimetableSlotItem[]>("/schools/timetable"),
        apiRequest<AssignmentItem[]>("/academics/assignments"),
        apiRequest<MessagingContact[]>("/academics/messaging/contacts"),
        apiRequest<MessageItem[]>("/academics/messages"),
      ]);
      setData(dash);
      setPayrollHistory(records);
      setScopedNotes(notesList);
      setTimetableSlots(tt);
      setAssignments(asgs);
      setContacts(msgContacts);
      setMessages(msgList);
      if (dash.assigned_classes.length > 0) {
        const firstKey = `${dash.assigned_classes[0].class_id}::${dash.assigned_classes[0].subject_id}`;
        setAttClassId((prev) => prev || dash.assigned_classes[0].class_id);
        setMarkAssignmentKey((prev) => prev || firstKey);
        setNoteAssignmentKey((prev) => prev || firstKey);
        setPaperAssignmentKey((prev) => prev || firstKey);
        setAsgAssignmentKey((prev) => prev || firstKey);
      }
      if (msgContacts.length > 0) {
        setMsgContactKey((prev) => prev || `${msgContacts[0].student_id}::${msgContacts[0].recipient_id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load teacher dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const uniqueClasses = useMemo(() => {
    if (!data) return [];
    const seen = new Map<string, string>();
    for (const item of data.assigned_classes) {
      if (!seen.has(item.class_id)) seen.set(item.class_id, item.class_name);
    }
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [data]);

  const loadAttendanceSheet = useCallback(async (classId: string, dateStr: string) => {
    if (!classId) return;
    try {
      const rows = await apiRequest<ClassStudentRow[]>(
        `/academics/classes/${classId}/students?attendance_date=${dateStr}`,
      );
      setAttRows(
        rows.map((r) => ({
          ...r,
          attendance_status: r.attendance_status ?? "present",
        })),
      );
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to load class roster");
    }
  }, []);

  useEffect(() => {
    if (activeTab === "attendance" && attClassId) {
      void loadAttendanceSheet(attClassId, attDate);
    }
  }, [activeTab, attClassId, attDate, loadAttendanceSheet]);

  useEffect(() => {
    if (activeTab !== "marks" || !markAssignmentKey) return;
    const [classId] = markAssignmentKey.split("::");
    if (!classId) return;
    apiRequest<ExamOption[]>(`/academics/exams?class_id=${classId}`)
      .then((res) => {
        setExams(res);
        setSelectedExamId(res[0]?.id ?? "");
      })
      .catch((err) => {
        setStatusBanner(err instanceof Error ? err.message : "Failed to load exams");
      });
  }, [activeTab, markAssignmentKey]);

  useEffect(() => {
    if (activeTab !== "marks" || !selectedExamId || !markAssignmentKey) return;
    const [, subjectId] = markAssignmentKey.split("::");
    if (!subjectId) return;
    apiRequest<MarkEntryRow[]>(`/academics/marks?exam_id=${selectedExamId}&subject_id=${subjectId}`)
      .then((res) => setMarkRows(res))
      .catch((err) => setStatusBanner(err instanceof Error ? err.message : "Failed to load marks sheet"));
  }, [activeTab, selectedExamId, markAssignmentKey]);

  const handleSaveAttendance = async () => {
    if (!attClassId || attRows.length === 0) return;
    setSavingAtt(true);
    try {
      const res = await apiRequest<{ status: string; records_saved: number }>("/academics/attendance/bulk", {
        method: "POST",
        body: JSON.stringify({
          class_id: attClassId,
          attendance_date: attDate,
          records: attRows.map((r) => ({
            student_id: r.student_id,
            status: r.attendance_status ?? "present",
            remarks: r.remarks ?? null,
          })),
        }),
      });
      setStatusBanner(`Attendance saved for ${res.records_saved} student(s) on ${attDate}.`);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to save attendance");
    } finally {
      setSavingAtt(false);
    }
  };

  const handleSaveMarks = async () => {
    const [, subjectId] = markAssignmentKey.split("::");
    if (!selectedExamId || !subjectId) return;
    const validEntries = markRows.filter((r) => r.marks_obtained !== null && r.marks_obtained !== undefined);
    if (validEntries.length === 0) {
      setStatusBanner("Enter marks for at least one student before saving.");
      return;
    }
    setSavingMarks(true);
    try {
      const res = await apiRequest<{ status: string; marks_saved: number }>("/academics/marks/bulk", {
        method: "POST",
        body: JSON.stringify({
          exam_id: selectedExamId,
          subject_id: subjectId,
          entries: validEntries.map((r) => ({
            student_id: r.student_id,
            marks_obtained: Number(r.marks_obtained),
            max_marks: Number(r.max_marks || 100),
            teacher_remarks: r.teacher_remarks ?? null,
          })),
        }),
      });
      setStatusBanner(`Saved marks & calculated CBSE grades for ${res.marks_saved} student(s).`);
      const refreshed = await apiRequest<MarkEntryRow[]>(
        `/academics/marks?exam_id=${selectedExamId}&subject_id=${subjectId}`,
      );
      setMarkRows(refreshed);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to save marks");
    } finally {
      setSavingMarks(false);
    }
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingLeave(true);
    try {
      await apiRequest("/payroll/leaves", {
        method: "POST",
        body: JSON.stringify({
          leave_type: leaveType,
          start_date: leaveStart,
          end_date: leaveEnd,
          reason: leaveReason,
        }),
      });
      setLeaveReason("");
      setStatusBanner("Leave request submitted to Principal/Admin for approval.");
      await loadDashboard();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to submit leave request");
    } finally {
      setSubmittingLeave(false);
    }
  };

  const handleDownloadPayslip = async (record: PayrollRecordItem) => {
    try {
      await downloadPdf(`/payroll/payslips/${record.id}/pdf`, `payslip-${record.payslip_number}.pdf`);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to download payslip PDF");
    }
  };

  const handleUploadNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const [classId, subjectId] = noteAssignmentKey.split("::");
    if (!classId || !subjectId) return;
    setUploadingNote(true);
    try {
      const formData = new FormData();
      formData.append("class_id", classId);
      formData.append("subject_id", subjectId);
      formData.append("title", noteTitle);
      formData.append("chapter", noteChapter);
      formData.append("content_text", noteText);
      if (noteFile) {
        formData.append("file", noteFile);
      }
      const res = await uploadFormData<{ title: string; chunks_indexed: number }>(
        "/academics/notes/upload",
        formData,
      );
      setNoteTitle("");
      setNoteChapter("");
      setNoteText("");
      setNoteFile(null);
      setStatusBanner(
        `Uploaded "${res.title}" and indexed ${res.chunks_indexed} scoped RAG chunk(s) into pgvector.`,
      );
      await loadDashboard();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to upload & index study note");
    } finally {
      setUploadingNote(false);
    }
  };

  const handleOcrPhotoScan = async (file: File | null) => {
    if (!file) return;
    setExtractingOcr(true);
    setNoteFile(file);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await uploadFormData<{ mode: string; filename: string; extracted_text: string }>(
        "/academics/notes/ocr-preview",
        form,
      );
      setNoteText((prev) => (prev ? `${prev}\n\n${res.extracted_text}` : res.extracted_text));
      setStatusBanner(`Extracted classroom photo text from "${res.filename}" (${res.mode}). Review and index below.`);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to extract text from photo");
    } finally {
      setExtractingOcr(false);
    }
  };

  const handleToggleSubmissions = async (assignmentId: string) => {
    if (expandedAsgId === assignmentId) {
      setExpandedAsgId(null);
      return;
    }
    setExpandedAsgId(assignmentId);
    try {
      const subs = await apiRequest<AssignmentSubmissionItem[]>(
        `/academics/assignments/${assignmentId}/submissions`,
      );
      setSubmissionsByAsg((prev) => ({ ...prev, [assignmentId]: subs }));
      setGradeDrafts((prev) => {
        const next = { ...prev };
        for (const s of subs) {
          if (!next[s.id]) {
            next[s.id] = {
              marks: s.marks_awarded !== null && s.marks_awarded !== undefined ? String(s.marks_awarded) : "",
              feedback: s.teacher_feedback ?? "",
            };
          }
        }
        return next;
      });
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to load submissions");
    }
  };

  const handleAiSuggestGrade = async (assignmentId: string, subId: string) => {
    setSuggestingSubId(subId);
    try {
      const res = await apiRequest<AiGradeSuggestion>(
        `/academics/assignments/${assignmentId}/submissions/${subId}/ai-suggest`,
        { method: "POST" },
      );
      setGradeDrafts((prev) => ({
        ...prev,
        [subId]: { marks: String(res.suggested_marks), feedback: res.suggested_feedback },
      }));
      setStatusBanner(`AI suggested ${res.suggested_marks} marks (${res.mode}). Review & save below.`);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to suggest AI grade");
    } finally {
      setSuggestingSubId(null);
    }
  };

  const handleSaveSubmissionGrade = async (assignmentId: string, subId: string) => {
    const draft = gradeDrafts[subId];
    if (!draft) return;
    setSavingSubId(subId);
    try {
      const updated = await apiRequest<AssignmentSubmissionItem>(
        `/academics/assignments/${assignmentId}/submissions/${subId}/grade`,
        {
          method: "PATCH",
          body: JSON.stringify({
            marks_awarded: Number(draft.marks || 0),
            teacher_feedback: draft.feedback || "Reviewed.",
          }),
        },
      );
      setSubmissionsByAsg((prev) => ({
        ...prev,
        [assignmentId]: (prev[assignmentId] ?? []).map((s) => (s.id === subId ? updated : s)),
      }));
      setStatusBanner(`Saved grade ${updated.marks_awarded} for ${updated.student_name}.`);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to save grade");
    } finally {
      setSavingSubId(null);
    }
  };

  const handleGenerateQuestionPaper = async (e: React.FormEvent) => {
    e.preventDefault();
    const [classId, subjectId] = paperAssignmentKey.split("::");
    if (!classId || !subjectId) return;
    setGeneratingPaper(true);
    try {
      const res = await apiRequest<QuestionPaperResponse>("/ai/teacher/question-paper", {
        method: "POST",
        body: JSON.stringify({
          class_id: classId,
          subject_id: subjectId,
          exam_title: paperTitle,
          topics: paperTopics.trim() || null,
          total_marks: Number(paperMarks),
          difficulty: paperDifficulty,
          include_answer_key: includeAnswerKey,
        }),
      });
      setGeneratedPaper(res);
      setStatusBanner(`Generated "${res.exam_title}" (${res.total_marks} marks, grounded in ${res.grounded_notes_count} syllabus chunks).`);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to generate question paper");
    } finally {
      setGeneratingPaper(false);
    }
  };

  const handleDownloadQuestionPaperPdf = async () => {
    const [classId, subjectId] = paperAssignmentKey.split("::");
    if (!classId || !subjectId) return;
    try {
      await downloadPostPdf(
        "/ai/teacher/question-paper/pdf",
        {
          class_id: classId,
          subject_id: subjectId,
          exam_title: paperTitle,
          topics: paperTopics.trim() || null,
          total_marks: Number(paperMarks),
          difficulty: paperDifficulty,
          include_answer_key: includeAnswerKey,
        },
        "question-paper.pdf",
      );
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to export question paper PDF");
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    const [classId, subjectId] = asgAssignmentKey.split("::");
    if (!classId || !subjectId) return;
    setCreatingAsg(true);
    try {
      const created = await apiRequest<AssignmentItem>("/academics/assignments", {
        method: "POST",
        body: JSON.stringify({
          class_id: classId,
          subject_id: subjectId,
          title: asgTitle,
          instructions: asgInstructions,
          due_date: asgDueDate,
          max_marks: 20,
        }),
      });
      setAsgTitle("");
      setAsgInstructions("");
      setStatusBanner(`Published assignment "${created.title}" for ${created.class_name}.`);
      await loadDashboard();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to publish assignment");
    } finally {
      setCreatingAsg(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const [studentId, recipientId] = msgContactKey.split("::");
    if (!studentId || !recipientId) return;
    setSendingMsg(true);
    try {
      await apiRequest("/academics/messages", {
        method: "POST",
        body: JSON.stringify({
          student_id: studentId,
          recipient_id: recipientId,
          subject: msgSubject,
          body: msgBody,
        }),
      });
      setMsgSubject("");
      setMsgBody("");
      setStatusBanner("Message sent to parent.");
      await loadDashboard();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setSendingMsg(false);
    }
  };

  if (loading) {
    return <div className="text-sm text-muted-foreground">Loading teacher workspace...</div>;
  }
  if (error || !data) {
    return <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>;
  }

  return (
    <div className="space-y-6">
      {/* Mobile Compact Quick-Switch Pills (covers tabs beyond the 5-slot bottom bar) */}
      <div className="flex items-center justify-between gap-2 md:hidden">
        <div className="no-scrollbar touch-scroll flex flex-1 items-center gap-1.5 overflow-x-auto pb-1">
          {[
            { id: "overview" as TeacherTab, label: "Overview" },
            { id: "attendance" as TeacherTab, label: "Attendance" },
            { id: "marks" as TeacherTab, label: "Marks" },
            { id: "notes" as TeacherTab, label: "Notes" },
            { id: "ai-paper" as TeacherTab, label: "AI Paper" },
            { id: "comms" as TeacherTab, label: "Timetable" },
            { id: "payroll" as TeacherTab, label: "Payslips" },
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
        <Badge variant="outline" className="shrink-0 text-[11px]">
          {data.teacher.employee_code ?? "Faculty"}
        </Badge>
      </div>

      {/* Desktop Navigation Tabs */}
      <div className="hidden md:flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-2 shadow-sm">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "overview" as TeacherTab, label: "Overview & Leaves" },
            { id: "attendance" as TeacherTab, label: "Mark Attendance" },
            { id: "marks" as TeacherTab, label: "Enter Marks" },
            { id: "notes" as TeacherTab, label: "Notes & RAG Vault" },
            { id: "ai-paper" as TeacherTab, label: "AI Question Paper" },
            { id: "comms" as TeacherTab, label: "Timetable & Comms" },
            { id: "payroll" as TeacherTab, label: "Payslips & Salary" },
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
        <Badge variant="outline">Faculty ID: {data.teacher.employee_code ?? "N/A"}</Badge>
      </div>

      {statusBanner && (
        <div className="flex items-center justify-between rounded-lg border border-primary/25 bg-primary/10 px-4 py-2.5 text-xs text-foreground">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-primary" />
            {statusBanner}
          </span>
          <button type="button" className="font-semibold underline" onClick={() => setStatusBanner(null)}>
            Dismiss
          </button>
        </div>
      )}

      {activeTab === "overview" && (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="border-border bg-card">
              <CardHeader className="pb-2">
                <CardDescription>Daily Attendance</CardDescription>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarCheck className="h-4 w-4 text-primary" />
                  Mark Bulk Attendance
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-xs text-muted-foreground">
                  Record present/absent status for your assigned sections ({data.total_students_taught} students).
                </p>
                <Button size="sm" onClick={() => setActiveTab("attendance")}>
                  Open Attendance Sheet
                </Button>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardHeader className="pb-2">
                <CardDescription>Assessments</CardDescription>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ClipboardEdit className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Enter Exam Marks
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-xs text-muted-foreground">
                  Submit subject marks &amp; remarks with automatic CBSE grading.
                </p>
                <Button size="sm" variant="outline" onClick={() => setActiveTab("marks")}>
                  Open Marks Grid
                </Button>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardHeader className="pb-2">
                <CardDescription>Gemini 2.5 Flash</CardDescription>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Sparkles className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  AI Question Paper Studio
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="mb-3 text-xs text-muted-foreground">
                  Generate CBSE blueprint question papers &amp; answer keys from your notes.
                </p>
                <Button size="sm" variant="secondary" onClick={() => setActiveTab("ai-paper")}>
                  Open AI Paper Studio
                </Button>
              </CardContent>
            </Card>
          </div>

          {/* Interactive Teaching & Payroll Graphs */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <BarChart3 className="h-4 w-4 text-primary" />
                      {teacherChartMode === "roster" ? "Class Roster Strength" : "Notes & Homework Coverage"}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {teacherChartMode === "roster"
                        ? "Enrolled students across your assigned subjects"
                        : "Indexed RAG notes & assignments by subject"}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border bg-muted/50 p-1">
                    <button
                      type="button"
                      onClick={() => setTeacherChartMode("roster")}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                        teacherChartMode === "roster" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                      )}
                    >
                      Students
                    </button>
                    <button
                      type="button"
                      onClick={() => setTeacherChartMode("content")}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                        teacherChartMode === "content" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                      )}
                    >
                      Notes &amp; Tasks
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    {teacherChartMode === "roster" ? (
                      <BarChart
                        data={data.assigned_classes.map((ac) => ({
                          name: `${ac.class_name.replace("Grade ", "G")} (${ac.subject_code})`,
                          Students: ac.student_count,
                        }))}
                        margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                        <XAxis dataKey="name" tick={CHART_TICK_STYLE} />
                        <YAxis allowDecimals={false} tick={CHART_TICK_STYLE} />
                        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                        <Bar dataKey="Students" fill={CHART_COLORS.primary} radius={[6, 6, 0, 0]} />
                      </BarChart>
                    ) : (
                      <BarChart
                        data={data.assigned_classes.map((ac) => ({
                          name: `${ac.class_name.replace("Grade ", "G")} (${ac.subject_code})`,
                          Notes: scopedNotes.filter(
                            (n) => n.class_id === ac.class_id && n.subject_id === ac.subject_id,
                          ).length,
                          Assignments: assignments.filter(
                            (a) => a.class_id === ac.class_id && a.subject_id === ac.subject_id,
                          ).length,
                        }))}
                        margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                        <XAxis dataKey="name" tick={CHART_TICK_STYLE} />
                        <YAxis allowDecimals={false} tick={CHART_TICK_STYLE} />
                        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                        <Legend wrapperStyle={{ fontSize: "11px" }} />
                        <Bar dataKey="Notes" fill={CHART_COLORS.emerald} radius={[5, 5, 0, 0]} />
                        <Bar dataKey="Assignments" fill={CHART_COLORS.amber} radius={[5, 5, 0, 0]} />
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
                      <IndianRupee className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      Payroll &amp; Deductions Trend (₹)
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Gross vs Net credited pay across processed cycles
                    </CardDescription>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setActiveTab("payroll")}>
                    Payslips
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[...payrollHistory]
                        .slice(0, 6)
                        .reverse()
                        .map((pr) => ({
                          period: formatMonthYear(pr.pay_month, pr.pay_year),
                          Gross: pr.gross_pay_inr,
                          Net: pr.net_pay_inr,
                          Deductions:
                            pr.pf_deduction_inr + pr.tds_deduction_inr + pr.professional_tax_inr + pr.leave_deduction_inr,
                        }))}
                      margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_COLOR} />
                      <XAxis dataKey="period" tick={CHART_TICK_STYLE} />
                      <YAxis tick={CHART_TICK_STYLE} />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Bar dataKey="Gross" fill={CHART_COLORS.muted} radius={[5, 5, 0, 0]} />
                      <Bar dataKey="Net" fill={CHART_COLORS.emerald} radius={[5, 5, 0, 0]} />
                      <Bar dataKey="Deductions" fill={CHART_COLORS.amber} radius={[5, 5, 0, 0]} />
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
                  <BookOpen className="h-4 w-4 text-primary" />
                  Assigned Classes &amp; Subjects
                </CardTitle>
                <CardDescription>Strictly scoped to your teacher assignments</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                {data.assigned_classes.map((item) => (
                  <div key={`${item.class_id}-${item.subject_id}`} className="rounded-lg border bg-muted/40 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-foreground">{item.subject_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {item.class_name} • {item.room_number ?? "Room TBD"}
                        </p>
                      </div>
                      <Badge variant="outline">{item.subject_code}</Badge>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <Users className="h-3.5 w-3.5" />
                        {item.student_count} students
                      </span>
                      {item.is_class_teacher && <Badge variant="success">Class Teacher</Badge>}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card id="payroll">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2">
                    <IndianRupee className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    Latest Payslip
                  </CardTitle>
                  {data.latest_payslip && (
                    <Badge variant="success" className="capitalize">
                      {data.latest_payslip.status}
                    </Badge>
                  )}
                </div>
                <CardDescription>
                  {data.latest_payslip
                    ? `${formatMonthYear(data.latest_payslip.pay_month, data.latest_payslip.pay_year)} • ${data.latest_payslip.payslip_number}`
                    : "No payroll processed yet"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {data.latest_payslip ? (
                  <div className="space-y-3 text-sm">
                    <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-emerald-700 dark:text-emerald-300">
                      <p className="text-xs text-emerald-600 dark:text-emerald-400">Net Credited Pay</p>
                      <p className="text-2xl font-bold">{formatINR(data.latest_payslip.net_pay_inr)}</p>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between text-muted-foreground">
                        <span>Gross Earnings</span>
                        <span className="font-medium text-foreground">
                          {formatINR(data.latest_payslip.gross_pay_inr)}
                        </span>
                      </div>
                      <div className="flex justify-between text-muted-foreground">
                        <span>Employee PF (12%)</span>
                        <span className="text-red-600 dark:text-red-400">-{formatINR(data.latest_payslip.pf_deduction_inr)}</span>
                      </div>
                      <div className="flex justify-between text-muted-foreground">
                        <span>TDS Deduction</span>
                        <span className="text-red-600 dark:text-red-400">-{formatINR(data.latest_payslip.tds_deduction_inr)}</span>
                      </div>
                      <div className="flex justify-between text-muted-foreground">
                        <span>Professional Tax</span>
                        <span className="text-red-600 dark:text-red-400">
                          -{formatINR(data.latest_payslip.professional_tax_inr)}
                        </span>
                      </div>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() => void handleDownloadPayslip(data.latest_payslip!)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Payslip PDF
                    </Button>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Payslips will appear once payroll runs.</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Leave Request Form + History */}
          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <PlusCircle className="h-4 w-4 text-primary" />
                  Apply for Leave
                </CardTitle>
                <CardDescription>Unpaid leaves automatically adjust monthly LOP payroll</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleSubmitLeave(e)} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground/90">Leave Type</label>
                    <select
                      value={leaveType}
                      onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="casual">Casual Leave</option>
                      <option value="sick">Sick Leave</option>
                      <option value="earned">Earned Leave</option>
                      <option value="unpaid">Unpaid Leave (LOP)</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-foreground/90">Start Date</label>
                      <Input type="date" value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} required />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-foreground/90">End Date</label>
                      <Input type="date" value={leaveEnd} onChange={(e) => setLeaveEnd(e.target.value)} required />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground/90">Reason</label>
                    <Input
                      value={leaveReason}
                      onChange={(e) => setLeaveReason(e.target.value)}
                      placeholder="Brief reason for leave"
                      minLength={4}
                      required
                    />
                  </div>
                  <Button type="submit" size="sm" className="w-full" disabled={submittingLeave}>
                    {submittingLeave ? "Submitting..." : "Submit Leave Request"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card id="leaves" className="lg:col-span-2">
              <CardHeader>
                <CardTitle>My Leave Requests</CardTitle>
                <CardDescription>Leave history &amp; casual leave quota status</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {data.leave_requests.map((lr) => (
                  <div
                    key={lr.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium capitalize text-foreground">
                        {lr.leave_type} Leave ({lr.total_days} day{lr.total_days > 1 ? "s" : ""})
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {lr.start_date} to {lr.end_date} — {lr.reason}
                      </p>
                    </div>
                    <Badge
                      variant={
                        lr.status === "approved"
                          ? "success"
                          : lr.status === "pending"
                            ? "warning"
                            : "destructive"
                      }
                      className="capitalize"
                    >
                      {lr.status}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {activeTab === "attendance" && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CalendarCheck className="h-4 w-4 text-primary" />
                  Bulk Attendance Sheet
                </CardTitle>
                <CardDescription>Mark daily attendance for your assigned class section</CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">Class</label>
                  <select
                    value={attClassId}
                    onChange={(e) => setAttClassId(e.target.value)}
                    className="h-10 rounded-md border border-input bg-background text-foreground px-3 text-base md:h-9 md:text-sm"
                  >
                    {uniqueClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">Date</label>
                  <Input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className="w-full sm:w-40" />
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Quick summary & one-tap Mark All Present */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  Present: {attRows.filter((r) => r.attendance_status === "present").length}
                </span>
                <span className="text-border">•</span>
                <span className="font-semibold text-red-600 dark:text-red-400">
                  Absent: {attRows.filter((r) => r.attendance_status === "absent").length}
                </span>
                <span className="text-border">•</span>
                <span className="font-semibold text-amber-600 dark:text-amber-400">
                  Late: {attRows.filter((r) => r.attendance_status === "late").length}
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setAttRows((prev) => prev.map((item) => ({ ...item, attendance_status: "present" })))
                }
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Mark All Present
              </Button>
            </div>

            {/* Mobile stacked attendance cards */}
            <div className="space-y-2.5 md:hidden">
              {attRows.map((row) => (
                <div key={row.student_id} className="rounded-xl border bg-card p-3.5 shadow-sm">
                  <div className="mb-2.5 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-foreground">{row.full_name}</p>
                      <p className="font-mono text-xs text-muted-foreground">Roll #{row.roll_number}</p>
                    </div>
                    <Badge
                      variant={
                        row.attendance_status === "present"
                          ? "success"
                          : row.attendance_status === "absent"
                            ? "destructive"
                            : "warning"
                      }
                      className="capitalize"
                    >
                      {row.attendance_status}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(["present", "absent", "late"] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          setAttRows((prev) =>
                            prev.map((item) =>
                              item.student_id === row.student_id ? { ...item, attendance_status: st } : item,
                            ),
                          )
                        }
                        className={cn(
                          "min-h-[40px] rounded-lg border text-xs font-semibold capitalize transition-all active:scale-95",
                          row.attendance_status === st
                            ? st === "present"
                              ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                              : st === "absent"
                                ? "border-red-600 bg-red-600 text-white shadow-sm"
                                : "border-amber-600 bg-amber-600 text-white shadow-sm"
                            : "border-border bg-muted/50 text-muted-foreground",
                        )}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase text-muted-foreground">
                    <th className="py-2 pr-4">Roll #</th>
                    <th className="py-2 pr-4">Student Name</th>
                    <th className="py-2 pr-4">Admission #</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {attRows.map((row) => (
                    <tr key={row.student_id}>
                      <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">#{row.roll_number}</td>
                      <td className="py-3 pr-4 font-medium text-foreground">{row.full_name}</td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">{row.admission_number ?? "-"}</td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {(["present", "absent", "late", "excused"] as AttendanceStatusType[]).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() =>
                                setAttRows((prev) =>
                                  prev.map((item) =>
                                    item.student_id === row.student_id ? { ...item, attendance_status: st } : item,
                                  ),
                                )
                              }
                              className={cn(
                                "rounded-md border px-2.5 py-1 text-xs font-medium capitalize transition-colors",
                                row.attendance_status === st
                                  ? st === "present"
                                    ? "border-emerald-600 bg-emerald-600 text-white"
                                    : st === "absent"
                                      ? "border-red-600 bg-red-600 text-white"
                                      : "border-amber-600 bg-amber-600 text-white"
                                  : "border-border bg-background text-foreground hover:bg-muted",
                              )}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <Button
                className="w-full sm:w-auto"
                onClick={() => void handleSaveAttendance()}
                disabled={savingAtt || attRows.length === 0}
              >
                {savingAtt ? "Saving Attendance..." : "Save Class Attendance"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {activeTab === "marks" && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ClipboardEdit className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Exam Marks Entry Grid
                </CardTitle>
                <CardDescription>Auto-calculates CBSE grades on save</CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">Class &amp; Subject</label>
                  <select
                    value={markAssignmentKey}
                    onChange={(e) => setMarkAssignmentKey(e.target.value)}
                    className="h-10 rounded-md border border-input bg-background text-foreground px-3 text-base md:h-9 md:text-sm"
                  >
                    {data.assigned_classes.map((ac) => (
                      <option key={`${ac.class_id}::${ac.subject_id}`} value={`${ac.class_id}::${ac.subject_id}`}>
                        {ac.class_name} — {ac.subject_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">Exam</label>
                  <select
                    value={selectedExamId}
                    onChange={(e) => setSelectedExamId(e.target.value)}
                    className="h-10 rounded-md border border-input bg-background text-foreground px-3 text-base md:h-9 md:text-sm"
                  >
                    {exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.name} ({ex.term})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Mobile stacked marks cards */}
            <div className="space-y-3 md:hidden">
              {markRows.map((row) => {
                const liveGrade = row.grade ?? computeCbseGradePreview(row.marks_obtained, row.max_marks);
                return (
                  <div key={row.student_id} className="space-y-2.5 rounded-xl border bg-card p-3.5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-foreground">{row.full_name}</p>
                        <p className="font-mono text-xs text-muted-foreground">
                          Roll #{row.roll_number} • Max {row.max_marks}
                        </p>
                      </div>
                      <Badge variant="outline">Grade {liveGrade}</Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Marks</label>
                        <Input
                          type="number"
                          min={0}
                          max={row.max_marks}
                          step="0.5"
                          value={row.marks_obtained ?? ""}
                          onChange={(e) => {
                            const val = e.target.value === "" ? null : Number(e.target.value);
                            setMarkRows((prev) =>
                              prev.map((m) =>
                                m.student_id === row.student_id
                                  ? {
                                      ...m,
                                      marks_obtained: val,
                                      grade: computeCbseGradePreview(val, row.max_marks),
                                    }
                                  : m,
                              ),
                            );
                          }}
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="mb-1 block text-[11px] font-medium text-muted-foreground">Teacher Remarks</label>
                        <Input
                          value={row.teacher_remarks ?? ""}
                          onChange={(e) =>
                            setMarkRows((prev) =>
                              prev.map((m) =>
                                m.student_id === row.student_id ? { ...m, teacher_remarks: e.target.value } : m,
                              ),
                            )
                          }
                          placeholder="Feedback for parent..."
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase text-muted-foreground">
                    <th className="py-2 pr-4">Roll #</th>
                    <th className="py-2 pr-4">Student</th>
                    <th className="py-2 pr-4">Marks Obtained</th>
                    <th className="py-2 pr-4">Max</th>
                    <th className="py-2 pr-4">Grade</th>
                    <th className="py-2">Teacher Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {markRows.map((row) => (
                    <tr key={row.student_id}>
                      <td className="py-2.5 pr-4 font-mono text-xs text-muted-foreground">#{row.roll_number}</td>
                      <td className="py-2.5 pr-4 font-medium text-foreground">{row.full_name}</td>
                      <td className="py-2.5 pr-4">
                        <Input
                          type="number"
                          min={0}
                          max={row.max_marks}
                          step="0.5"
                          value={row.marks_obtained ?? ""}
                          onChange={(e) => {
                            const val = e.target.value === "" ? null : Number(e.target.value);
                            setMarkRows((prev) =>
                              prev.map((m) => (m.student_id === row.student_id ? { ...m, marks_obtained: val } : m)),
                            );
                          }}
                          className="w-24"
                        />
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-muted-foreground">{row.max_marks}</td>
                      <td className="py-2.5 pr-4">
                        <Badge variant="outline">{row.grade ?? "-"}</Badge>
                      </td>
                      <td className="py-2.5">
                        <Input
                          value={row.teacher_remarks ?? ""}
                          onChange={(e) =>
                            setMarkRows((prev) =>
                              prev.map((m) =>
                                m.student_id === row.student_id ? { ...m, teacher_remarks: e.target.value } : m,
                              ),
                            )
                          }
                          placeholder="Feedback for parent & student"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <Button
                className="w-full sm:w-auto"
                onClick={() => void handleSaveMarks()}
                disabled={savingMarks || markRows.length === 0}
              >
                {savingMarks ? "Saving Marks..." : "Save Exam Marks"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {activeTab === "payroll" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <IndianRupee className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Immutable Payroll History &amp; PDF Payslips
            </CardTitle>
            <CardDescription>Download official PDF payslips with PF, TDS, and LOP breakdown</CardDescription>
          </CardHeader>
          <CardContent>
            {/* Mobile stacked payslip cards */}
            <div className="space-y-3 md:hidden">
              {payrollHistory.map((pr) => (
                <div key={pr.id} className="rounded-xl border bg-card p-3.5 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-semibold text-foreground/90">{pr.payslip_number}</p>
                      <p className="mt-0.5 text-lg font-bold text-emerald-600 dark:text-emerald-400">{formatINR(pr.net_pay_inr)}</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => void handleDownloadPayslip(pr)}>
                      <Download className="h-3.5 w-3.5" />
                      PDF
                    </Button>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-3 border-t pt-2 text-xs text-muted-foreground">
                    <span>Gross: {formatINR(pr.gross_pay_inr)}</span>
                    <span className="text-red-600 dark:text-red-400">
                      Tax/PF: -{formatINR(pr.pf_deduction_inr + pr.tds_deduction_inr + pr.professional_tax_inr)}
                    </span>
                    {pr.leave_deduction_inr > 0 && (
                      <span className="text-amber-600 dark:text-amber-400">LOP: -{formatINR(pr.leave_deduction_inr)}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase text-muted-foreground">
                    <th className="py-2 pr-4">Period</th>
                    <th className="py-2 pr-4">Payslip #</th>
                    <th className="py-2 pr-4 text-right">Gross</th>
                    <th className="py-2 pr-4 text-right">PF + TDS + PT</th>
                    <th className="py-2 pr-4 text-right">LOP</th>
                    <th className="py-2 pr-4 text-right">Net Pay</th>
                    <th className="py-2 text-right">PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {payrollHistory.map((pr) => (
                    <tr key={pr.id}>
                      <td className="py-3 pr-4 font-medium">{formatMonthYear(pr.pay_month, pr.pay_year)}</td>
                      <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">{pr.payslip_number}</td>
                      <td className="py-3 pr-4 text-right">{formatINR(pr.gross_pay_inr)}</td>
                      <td className="py-3 pr-4 text-right text-red-600 dark:text-red-400">
                        -{formatINR(pr.pf_deduction_inr + pr.tds_deduction_inr + pr.professional_tax_inr)}
                      </td>
                      <td className="py-3 pr-4 text-right text-amber-600 dark:text-amber-400">
                        {pr.leave_deduction_inr > 0 ? `-${formatINR(pr.leave_deduction_inr)}` : "-"}
                      </td>
                      <td className="py-3 pr-4 text-right font-bold text-emerald-600 dark:text-emerald-400">
                        {formatINR(pr.net_pay_inr)}
                      </td>
                      <td className="py-3 text-right">
                        <Button size="sm" variant="outline" onClick={() => void handleDownloadPayslip(pr)}>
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
      )}

      {activeTab === "notes" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Upload className="h-4 w-4 text-primary" />
                Upload &amp; Index Study Note
              </CardTitle>
              <CardDescription>
                Chunks &amp; embeds notes into pgvector tagged with (school_id, class_id, subject_id)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleUploadNote(e)} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground/90">Class &amp; Subject</label>
                  <select
                    value={noteAssignmentKey}
                    onChange={(e) => setNoteAssignmentKey(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background text-foreground px-3 text-base md:h-9 md:text-sm"
                  >
                    {data.assigned_classes.map((ac) => (
                      <option key={`${ac.class_id}::${ac.subject_id}`} value={`${ac.class_id}::${ac.subject_id}`}>
                        {ac.class_name} — {ac.subject_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground/90">Note Title</label>
                  <Input
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="e.g., Arithmetic Progressions Summary"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground/90">Chapter</label>
                  <Input
                    value={noteChapter}
                    onChange={(e) => setNoteChapter(e.target.value)}
                    placeholder="e.g., Chapter 5: AP"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground/90">
                    Upload PDF / TXT / Board Photo
                  </label>
                  <Input
                    type="file"
                    accept="image/*,.pdf,.txt,.md"
                    onChange={(e) => setNoteFile(e.target.files?.[0] ?? null)}
                  />
                </div>
                <div className="rounded-lg border border-dashed bg-muted/40 p-2.5 text-xs">
                  <label className="flex cursor-pointer items-center justify-between gap-2 font-medium text-primary">
                    <span className="flex items-center gap-1.5">
                      <Camera className="h-4 w-4" />
                      {extractingOcr ? "Scanning photo via Gemini Vision..." : "Scan Board / Page Photo (AI OCR)"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="sr-only"
                      disabled={extractingOcr}
                      onChange={(e) => void handleOcrPhotoScan(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground/90">Syllabus Content / Key Formulas (Markdown)</label>
                  <textarea
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    rows={4}
                    placeholder="Paste definitions, formulas, or solved examples in Markdown to index for the Student AI Tutor..."
                    className="w-full rounded-md border border-input bg-background text-foreground p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                  {noteText.trim() && (
                    <div className="mt-2 rounded-lg border bg-muted/40 p-2.5">
                      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Rendered Markdown Preview
                      </p>
                      <MarkdownContent content={noteText} compact className="max-h-40 overflow-y-auto" />
                    </div>
                  )}
                </div>
                <Button type="submit" className="w-full" disabled={uploadingNote}>
                  {uploadingNote ? "Indexing Chunks..." : "Upload & Index for Student RAG"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                Indexed Notes Vault ({scopedNotes.length})
              </CardTitle>
              <CardDescription>Immediately searchable by students enrolled in the matching class</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {scopedNotes.map((n) => (
                <div key={n.id} className="rounded-lg border bg-muted/40 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{n.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {n.class_name} • {n.subject_name} ({n.subject_code}) • {n.chapter ?? "Notes"}
                      </p>
                    </div>
                    <Badge variant={n.is_indexed ? "success" : "secondary"}>
                      {n.is_indexed ? "RAG Indexed" : "Pending"}
                    </Badge>
                  </div>
                  {n.description && <MarkdownContent content={n.description} compact className="mt-1.5 text-muted-foreground" />}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "ai-paper" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                AI Question Paper Studio
              </CardTitle>
              <CardDescription>Generates CBSE blueprints grounded in your class notes</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleGenerateQuestionPaper(e)} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground/90">Class &amp; Subject</label>
                  <select
                    value={paperAssignmentKey}
                    onChange={(e) => setPaperAssignmentKey(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background text-foreground px-3 text-base md:h-9 md:text-sm"
                  >
                    {data.assigned_classes.map((ac) => (
                      <option key={`${ac.class_id}::${ac.subject_id}`} value={`${ac.class_id}::${ac.subject_id}`}>
                        {ac.class_name} — {ac.subject_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground/90">Exam Title</label>
                  <Input value={paperTitle} onChange={(e) => setPaperTitle(e.target.value)} required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-foreground/90">Focus Topics (Optional)</label>
                  <Input
                    value={paperTopics}
                    onChange={(e) => setPaperTopics(e.target.value)}
                    placeholder="e.g., Discriminant & Quadratic Formula"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground/90">Total Marks</label>
                    <Input
                      type="number"
                      min={10}
                      max={100}
                      value={paperMarks}
                      onChange={(e) => setPaperMarks(Number(e.target.value))}
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-foreground/90">Difficulty</label>
                    <select
                      value={paperDifficulty}
                      onChange={(e) => setPaperDifficulty(e.target.value as "easy" | "balanced" | "challenging")}
                      className="h-10 w-full rounded-md border border-input bg-background text-foreground px-3 text-base md:h-9 md:text-sm"
                    >
                      <option value="easy">Easy</option>
                      <option value="balanced">Balanced</option>
                      <option value="challenging">Challenging</option>
                    </select>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-foreground/90">
                  <input
                    type="checkbox"
                    checked={includeAnswerKey}
                    onChange={(e) => setIncludeAnswerKey(e.target.checked)}
                  />
                  Include CBSE Marking Scheme / Answer Key
                </label>
                <Button type="submit" className="w-full" disabled={generatingPaper}>
                  <Sparkles className="h-4 w-4" />
                  {generatingPaper ? "Generating Paper..." : "Generate Question Paper"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>{generatedPaper ? generatedPaper.exam_title : "Question Paper Preview"}</CardTitle>
                  <CardDescription>
                    {generatedPaper
                      ? `${generatedPaper.class_name} • ${generatedPaper.subject_name} • ${generatedPaper.total_marks} Marks (${generatedPaper.difficulty})`
                      : "Configure parameters on the left and click Generate Question Paper"}
                  </CardDescription>
                </div>
                {generatedPaper && (
                  <Button size="sm" variant="outline" onClick={() => void handleDownloadQuestionPaperPdf()}>
                    <Download className="h-3.5 w-3.5" />
                    Export PDF
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {generatedPaper ? (
                <div className="space-y-5 text-sm">
                  <div className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
                    <p className="font-semibold text-foreground">General Instructions</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {generatedPaper.instructions.map((inst, i) => (
                        <li key={i}>
                          <MarkdownContent content={inst} compact inline />
                        </li>
                      ))}
                    </ul>
                  </div>

                  {generatedPaper.sections.map((sec, sIdx) => (
                    <div key={sIdx} className="space-y-2.5">
                      <div className="flex items-center justify-between border-b pb-1">
                        <h4 className="font-semibold text-primary">{sec.title}</h4>
                        <span className="text-xs text-muted-foreground">{sec.description}</span>
                      </div>
                      {sec.questions.map((q) => (
                        <div key={q.q_no} className="rounded-lg border bg-card p-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 flex-1 items-start gap-1.5 text-foreground">
                              <span className="shrink-0 font-semibold">Q{q.q_no}.</span>
                              <MarkdownContent content={q.question} className="min-w-0 flex-1" />
                            </div>
                            <Badge variant="outline" className="shrink-0">
                              {q.marks}M
                            </Badge>
                          </div>
                          {q.answer_key && (
                            <div className="mt-2 rounded bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                              <span className="font-semibold">Marking Key: </span>
                              <MarkdownContent content={q.answer_key} compact inline />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                  Generated CBSE sections, questions, Bloom levels, and answer keys will appear here.
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "comms" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>My Weekly Teaching Timetable</CardTitle>
              <CardDescription>Conflict-free schedule generated by Google OR-Tools</CardDescription>
            </CardHeader>
            <CardContent>
              <TimetableGrid slots={timetableSlots} showClass showTeacher={false} />
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Class Assignments ({assignments.length})</CardTitle>
                <CardDescription>Create homework &amp; track student submissions</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={(e) => void handleCreateAssignment(e)} className="space-y-2.5 rounded-lg border bg-muted/40 p-3">
                  <select
                    value={asgAssignmentKey}
                    onChange={(e) => setAsgAssignmentKey(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background text-foreground px-3 text-base md:h-9 md:text-xs"
                  >
                    {data.assigned_classes.map((ac) => (
                      <option key={`${ac.class_id}::${ac.subject_id}`} value={`${ac.class_id}::${ac.subject_id}`}>
                        {ac.class_name} — {ac.subject_name}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={asgTitle}
                      onChange={(e) => setAsgTitle(e.target.value)}
                      placeholder="Assignment title"
                      required
                    />
                    <Input
                      type="date"
                      value={asgDueDate}
                      onChange={(e) => setAsgDueDate(e.target.value)}
                      required
                    />
                  </div>
                  <Input
                    value={asgInstructions}
                    onChange={(e) => setAsgInstructions(e.target.value)}
                    placeholder="Instructions for students..."
                    required
                  />
                  <Button type="submit" size="sm" disabled={creatingAsg}>
                    {creatingAsg ? "Publishing..." : "Publish Assignment"}
                  </Button>
                </form>

                <div className="space-y-2.5">
                  {assignments.map((a) => {
                    const isOpen = expandedAsgId === a.id;
                    const subs = submissionsByAsg[a.id] ?? [];
                    return (
                      <div key={a.id} className="rounded-lg border p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-foreground">{a.title}</p>
                            <p className="mt-0.5 text-muted-foreground">
                              {a.class_name} • {a.subject_name} • Due {a.due_date} ({a.max_marks}M)
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void handleToggleSubmissions(a.id)}
                          >
                            {isOpen ? "Hide" : `Review (${a.submissions_count})`}
                          </Button>
                        </div>

                        {isOpen && (
                          <div className="mt-3 space-y-2.5 border-t pt-2.5">
                            {subs.length === 0 ? (
                              <p className="text-muted-foreground">No student submissions yet.</p>
                            ) : (
                              subs.map((sub) => {
                                const draft = gradeDrafts[sub.id] ?? { marks: "", feedback: "" };
                                return (
                                  <div key={sub.id} className="space-y-2 rounded-lg border bg-muted/40 p-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                      <p className="font-semibold text-foreground">
                                        #{sub.roll_number} {sub.student_name}
                                      </p>
                                      <Badge variant={sub.status === "graded" ? "success" : "secondary"}>
                                        {sub.status}
                                      </Badge>
                                    </div>
                                    <p className="rounded border bg-card p-2 text-foreground/90">
                                      {sub.submission_text}
                                    </p>
                                    <div className="grid grid-cols-3 gap-2">
                                      <Input
                                        type="number"
                                        min={0}
                                        max={a.max_marks}
                                        step="0.5"
                                        placeholder={`/${a.max_marks}`}
                                        value={draft.marks}
                                        onChange={(e) =>
                                          setGradeDrafts((prev) => ({
                                            ...prev,
                                            [sub.id]: { ...draft, marks: e.target.value },
                                          }))
                                        }
                                      />
                                      <Input
                                        className="col-span-2"
                                        placeholder="Teacher feedback (Markdown supported)..."
                                        value={draft.feedback}
                                        onChange={(e) =>
                                          setGradeDrafts((prev) => ({
                                            ...prev,
                                            [sub.id]: { ...draft, feedback: e.target.value },
                                          }))
                                        }
                                      />
                                    </div>
                                    {draft.feedback.trim() && (
                                      <div className="rounded-md border bg-card px-2.5 py-1.5">
                                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                          Feedback Preview
                                        </span>
                                        <MarkdownContent content={draft.feedback} compact className="mt-0.5 text-foreground/90" />
                                      </div>
                                    )}
                                    <div className="flex flex-wrap justify-end gap-2">
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        disabled={suggestingSubId === sub.id}
                                        onClick={() => void handleAiSuggestGrade(a.id, sub.id)}
                                      >
                                        <Sparkles className="h-3.5 w-3.5" />
                                        {suggestingSubId === sub.id ? "Suggesting..." : "AI Suggest Grade"}
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        disabled={savingSubId === sub.id || !draft.marks}
                                        onClick={() => void handleSaveSubmissionGrade(a.id, sub.id)}
                                      >
                                        {savingSubId === sub.id ? "Saving..." : "Save Grade"}
                                      </Button>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Parent Messaging ({messages.length})</CardTitle>
                <CardDescription>Direct communication with parents of your assigned students</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={(e) => void handleSendMessage(e)} className="space-y-2.5 rounded-lg border bg-muted/40 p-3">
                  <select
                    value={msgContactKey}
                    onChange={(e) => setMsgContactKey(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background text-foreground px-3 text-base md:h-9 md:text-xs"
                  >
                    {contacts.map((c) => (
                      <option key={`${c.student_id}::${c.recipient_id}`} value={`${c.student_id}::${c.recipient_id}`}>
                        {c.recipient_name} (Parent of {c.student_name})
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
                    placeholder="Write message to parent..."
                    required
                  />
                  <Button type="submit" size="sm" disabled={sendingMsg || contacts.length === 0}>
                    {sendingMsg ? "Sending..." : "Send Message"}
                  </Button>
                </form>

                <div className="max-h-60 space-y-2 overflow-y-auto">
                  {messages.map((m) => (
                    <div key={m.id} className="rounded-lg border bg-card p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-foreground">{m.subject}</p>
                        <span className="text-[10px] text-muted-foreground">re {m.student_name}</span>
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
        </div>
      )}
    </div>
  );
}
