import React, { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  Download,
  FileText,
  Lock,
  Send,
  Sparkles,
} from "lucide-react";

import { TimetableGrid } from "@/components/TimetableGrid";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiRequest, downloadPdf } from "@/lib/api";
import type {
  AssignmentItem,
  ScopedTutorResponse,
  StudentDashboardResponse,
  TimetableSlotItem,
} from "@/types/educore";

interface TutorChatTurn {
  question: string;
  subjectName: string;
  response: ScopedTutorResponse;
}

export function StudentDashboard() {
  const [data, setData] = useState<StudentDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [chatHistory, setChatHistory] = useState<TutorChatTurn[]>([]);
  const [tutorError, setTutorError] = useState<string | null>(null);

  const [timetableSlots, setTimetableSlots] = useState<TimetableSlotItem[]>([]);
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [submissionDrafts, setSubmissionDrafts] = useState<Record<string, string>>({});
  const [submittingAsgId, setSubmittingAsgId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, tt, asgs] = await Promise.all([
        apiRequest<StudentDashboardResponse>("/academics/student-dashboard"),
        apiRequest<TimetableSlotItem[]>("/schools/timetable"),
        apiRequest<AssignmentItem[]>("/academics/assignments"),
      ]);
      setData(res);
      setTimetableSlots(tt);
      setAssignments(asgs);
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

  const handleAskTutor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSubjectId || !question.trim() || !data) return;
    setAsking(true);
    setTutorError(null);
    const qText = question.trim();
    const subjectName =
      data.subjects.find((s) => String(s.id) === selectedSubjectId)?.name ?? "Subject";
    try {
      const reply = await apiRequest<ScopedTutorResponse>("/ai/tutor/ask", {
        method: "POST",
        body: JSON.stringify({
          subject_id: selectedSubjectId,
          question: qText,
        }),
      });
      setChatHistory((prev) => [{ question: qText, subjectName, response: reply }, ...prev]);
      setQuestion("");
    } catch (err) {
      setTutorError(err instanceof Error ? err.message : "Failed to query scoped AI tutor");
    } finally {
      setAsking(false);
    }
  };

  if (loading) {
    return <div className="text-sm text-slate-500">Loading student learning hub...</div>;
  }
  if (error || !data) {
    return <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>;
  }

  return (
    <div className="space-y-6">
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
              <div key={m.id} className="rounded-lg border bg-slate-50 px-3 py-2 text-xs">
                <p className="font-semibold text-slate-900">
                  {m.subject_code}: {m.marks_obtained}/{m.max_marks}
                </p>
                <p className="text-slate-500">
                  {m.exam_name} ({m.grade ?? "-"})
                </p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardDescription>Attendance Summary</CardDescription>
            <CalendarCheck className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-slate-900">{data.attendance.percentage}%</div>
            <p className="mt-1 text-xs text-slate-500">
              {data.attendance.present_days} present • {data.attendance.late_days} late •{" "}
              {data.attendance.absent_days} absent
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Enrolled Subjects Grid */}
      <section id="subjects" className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Enrolled Subjects</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {data.subjects.map((sub) => (
            <Card key={String(sub.id)}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <Badge variant="secondary">{sub.code}</Badge>
                  <BookOpen className="h-4 w-4 text-primary" />
                </div>
                <CardTitle className="pt-2 text-base">{sub.name}</CardTitle>
                <CardDescription className="text-xs">Faculty: {sub.teacher_name}</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-xs font-medium text-slate-600">
                  {sub.notes_count} indexed study note{Number(sub.notes_count) === 1 ? "" : "s"}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Scoped Study Notes List */}
        <Card id="notes" className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-primary" />
              Class Notes Vault
            </CardTitle>
            <CardDescription>Scoped strictly to {data.class_name} syllabus</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.recent_notes.map((note) => (
              <div key={note.id} className="rounded-lg border bg-slate-50/70 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{note.title}</p>
                    <p className="text-xs text-slate-500">
                      {note.subject_name} • {note.chapter ?? "Notes"} • By{" "}
                      {note.uploaded_by_name ?? "Teacher"}
                    </p>
                  </div>
                  <Badge variant={note.is_indexed ? "success" : "secondary"}>
                    {note.is_indexed ? "RAG Indexed" : "Pending"}
                  </Badge>
                </div>
                {note.description && <p className="mt-2 text-xs text-slate-600">{note.description}</p>}
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Scoped AI Doubt-Solver */}
        <Card id="ai-tutor" className="border-indigo-200 bg-gradient-to-b from-indigo-50/50 to-white lg:col-span-3">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-primary" />
                Scoped AI Doubt-Solver
              </CardTitle>
              <Badge variant="outline" className="bg-white text-[11px]">
                Gemini 2.5 Flash • RAG
              </Badge>
            </div>
            <CardDescription className="text-xs">
              Vector search &amp; answers strictly scoped to your class &amp; subject (
              <span className="font-mono">school_id + class_id + subject_id</span>).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs text-slate-700">
              <Lock className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
              <span>
                Syllabus lock: <strong>{data.class_name}</strong> ({data.ai_tutor_scope.indexed_notes_count} indexed
                notes)
              </span>
            </div>

            <form onSubmit={(e) => void handleAskTutor(e)} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="subject-select">
                    Subject Scope
                  </label>
                  <select
                    id="subject-select"
                    value={selectedSubjectId}
                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    {data.subjects.map((s) => (
                      <option key={String(s.id)} value={String(s.id)}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="doubt-input">
                    Ask a syllabus question
                  </label>
                  <div className="flex gap-2">
                    <Input
                      id="doubt-input"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="e.g., How does discriminant D determine roots?"
                      className="bg-white"
                    />
                    <Button type="submit" disabled={asking || !question.trim()}>
                      <Send className="h-4 w-4" />
                      {asking ? "Thinking..." : "Ask"}
                    </Button>
                  </div>
                </div>
              </div>
            </form>

            {tutorError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {tutorError}
              </div>
            )}

            <div className="space-y-3">
              {chatHistory.map((turn, idx) => (
                <div key={idx} className="space-y-2.5 rounded-xl border bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-indigo-700">
                      {turn.subjectName} — “{turn.question}”
                    </p>
                    <Badge variant={turn.response.status === "gemini_rag" ? "success" : "secondary"}>
                      {turn.response.status === "gemini_rag" ? "Gemini 2.5 Flash" : "Scoped Local RAG"}
                    </Badge>
                  </div>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-slate-800">
                    {turn.response.answer}
                  </p>
                  {turn.response.citations.length > 0 && (
                    <div className="border-t pt-2.5">
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Retrieved Syllabus Chunks
                      </p>
                      <div className="space-y-1.5">
                        {turn.response.citations.slice(0, 2).map((cit, cIdx) => (
                          <div key={cIdx} className="rounded-md border bg-slate-50 p-2 text-xs">
                            <div className="flex items-center justify-between gap-2 font-medium text-slate-700">
                              <span>
                                {cit.title} {cit.chapter ? `(${cit.chapter})` : ""}
                              </span>
                              <span className="font-mono text-[11px] text-indigo-600">
                                sim {cit.similarity.toFixed(2)}
                              </span>
                            </div>
                            <p className="mt-1 line-clamp-2 text-[11px] text-slate-600">{cit.excerpt}</p>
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
      </div>

      {/* Assignments & Weekly Timetable */}
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardList className="h-4 w-4 text-primary" />
              Assignments ({assignments.length})
            </CardTitle>
            <CardDescription>Submit homework directly to your subject teacher</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {assignments.map((a) => (
              <div key={a.id} className="space-y-2 rounded-lg border bg-slate-50/70 p-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">{a.title}</p>
                    <p className="text-slate-500">
                      {a.subject_name} • Due {a.due_date} • {a.max_marks}M
                    </p>
                  </div>
                  <Badge variant={a.my_submission_status ? "success" : "warning"} className="capitalize">
                    {a.my_submission_status ?? "Pending"}
                  </Badge>
                </div>
                <p className="text-slate-600">{a.instructions}</p>
                {a.my_submission_text ? (
                  <p className="rounded border bg-white p-2 text-slate-700">
                    <strong>Submitted:</strong> {a.my_submission_text}
                  </p>
                ) : (
                  <div className="flex gap-2">
                    <Input
                      value={submissionDrafts[a.id] ?? ""}
                      onChange={(e) =>
                        setSubmissionDrafts((prev) => ({ ...prev, [a.id]: e.target.value }))
                      }
                      placeholder="Enter your answer or notes..."
                      className="h-8 bg-white text-xs"
                    />
                    <Button
                      size="sm"
                      className="h-8"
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

        <Card className="lg:col-span-3">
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
      </div>
    </div>
  );
}
