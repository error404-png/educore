import json
from collections import defaultdict
from typing import Any

from app.core.config import get_settings
from app.schemas.common import AttendanceSummary, ExamMarkItem


def _call_gemini_text(system_instruction: str, prompt: str, response_mime_type: str | None = None) -> str | None:
    settings = get_settings()
    if not settings.GEMINI_API_KEY:
        return None
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        cfg = types.GenerateContentConfig(
            system_instruction=system_instruction,
            temperature=0.3,
            response_mime_type=response_mime_type,
        )
        resp = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=prompt,
            config=cfg,
        )
        return (resp.text or "").strip() or None
    except Exception:
        return None


def answer_scoped_doubt(
    subject_name: str,
    class_name: str,
    question: str,
    retrieved_chunks: list[dict[str, Any]],
) -> tuple[str, str]:
    """
    Generate a student doubt answer strictly grounded in retrieved class/subject chunks.
    Returns (mode, answer_text).
    """
    if not retrieved_chunks:
        return (
            "local_rag_preview",
            f"No uploaded teacher study notes were found yet for {subject_name} ({class_name}). "
            "Ask your teacher to upload chapter notes so I can answer directly from your class syllabus.",
        )

    context_block = "\n\n".join(
        f"[Source {idx+1}: {c['title']} | {c.get('chapter') or 'Chapter'}]\n{c['chunk_text']}"
        for idx, c in enumerate(retrieved_chunks)
    )
    sys_prompt = (
        "You are EduCore AI Tutor for Indian school students. Answer the student's question "
        "STRICTLY using the provided teacher-uploaded study notes context. Do not invent facts "
        "outside the syllabus scope. Explain clearly step-by-step and cite the source note title."
    )
    user_prompt = (
        f"Class: {class_name}\nSubject: {subject_name}\n\n"
        f"Syllabus Notes Context:\n{context_block}\n\n"
        f"Student Question: {question}"
    )

    gemini_text = _call_gemini_text(sys_prompt, user_prompt)
    if gemini_text:
        return ("gemini_rag", gemini_text)

    top = retrieved_chunks[0]
    secondary = retrieved_chunks[1] if len(retrieved_chunks) > 1 else None
    answer_parts = [
        f"Based on your {class_name} {subject_name} notes ({top['title']}"
        + (f" — {top['chapter']}" if top.get("chapter") else "")
        + "):",
        "",
        top["chunk_text"],
    ]
    if secondary and secondary["similarity"] > 0.05:
        answer_parts.extend(["", f"Related point ({secondary['title']}): {secondary['chunk_text']}"])
    return ("local_rag_preview", "\n".join(answer_parts))


def analyze_student_trajectory(
    student_name: str,
    class_name: str,
    attendance: AttendanceSummary,
    marks: list[ExamMarkItem],
) -> dict[str, Any]:
    """
    Compute subject-level progression deltas and generate parent-facing AI insights.
    """
    by_subject: dict[str, list[ExamMarkItem]] = defaultdict(list)
    for m in marks:
        by_subject[m.subject_name].append(m)

    subject_deltas: list[dict[str, Any]] = []
    strengths: list[str] = []
    focus_areas: list[str] = []

    for subject_name, items in sorted(by_subject.items()):
        latest = items[-1]
        previous = items[-2] if len(items) > 1 else None
        delta = round(latest.percentage - previous.percentage, 1) if previous else 0.0
        subject_deltas.append(
            {
                "subject": subject_name,
                "latest_exam": latest.exam_name,
                "latest_pct": latest.percentage,
                "previous_pct": previous.percentage if previous else None,
                "delta_pct": delta,
                "grade": latest.grade or "-",
            }
        )
        if latest.percentage >= 85.0:
            strengths.append(f"{subject_name} ({latest.percentage:.0f}%, Grade {latest.grade or '-'})")
        elif latest.percentage < 78.0 or delta < 0:
            focus_areas.append(f"{subject_name} ({latest.percentage:.0f}% — {latest.teacher_remarks or 'needs practice'})")

    avg_pct = round(sum(d["latest_pct"] for d in subject_deltas) / len(subject_deltas), 1) if subject_deltas else 0.0
    positive_deltas = sum(1 for d in subject_deltas if d["delta_pct"] > 0)

    if avg_pct >= 82.0 and attendance.percentage >= 85.0:
        trajectory = "improving" if positive_deltas > 0 else "steady"
    else:
        trajectory = "needs_attention"

    marks_summary = "\n".join(
        f"- {d['subject']}: {d['latest_pct']}% in {d['latest_exam']} (change vs prior: {d['delta_pct']:+.1f}%)"
        for d in subject_deltas
    )
    sys_prompt = (
        "You are an academic counselor for Indian school parents. Return valid JSON with keys: "
        "summary (2 concise sentences), strengths (array of strings), focus_areas (array of strings), "
        "action_plan_for_parents (array of 3 practical weekly home-support recommendations)."
    )
    user_prompt = (
        f"Student: {student_name} ({class_name})\n"
        f"Attendance: {attendance.percentage}% ({attendance.present_days}/{attendance.total_days} days)\n"
        f"Exam Progression:\n{marks_summary}"
    )

    gemini_raw = _call_gemini_text(sys_prompt, user_prompt, response_mime_type="application/json")
    if gemini_raw:
        try:
            parsed = json.loads(gemini_raw)
            return {
                "mode": "gemini_ai",
                "overall_trajectory": trajectory,
                "average_percentage": avg_pct,
                "summary": parsed.get("summary", ""),
                "strengths": parsed.get("strengths") or strengths,
                "focus_areas": parsed.get("focus_areas") or focus_areas,
                "action_plan_for_parents": parsed.get("action_plan_for_parents") or [],
                "subject_deltas": subject_deltas,
            }
        except Exception:
            pass

    if not focus_areas and subject_deltas:
        lowest = min(subject_deltas, key=lambda x: x["latest_pct"])
        focus_areas.append(f"{lowest['subject']} ({lowest['latest_pct']:.0f}% — aim for 90%+ consistency)")

    summary = (
        f"{student_name} is maintaining a {avg_pct}% latest assessment average in {class_name} "
        f"with {attendance.percentage}% attendance. "
        + (
            f"Positive upward momentum was observed across {positive_deltas} subject(s) between consecutive exams."
            if positive_deltas > 0
            else "Consistent weekly revision will help convert strong fundamentals into higher board-exam scores."
        )
    )
    action_plan = [
        f"Maintain attendance above 90% (currently {attendance.percentage}%) so classroom problem-solving isn't missed.",
        f"Dedicate two 45-minute weekly revision blocks to {focus_areas[0].split(' (')[0] if focus_areas else 'core numericals'}.",
        "Review teacher remarks and attempt timed NCERT / PYQ practice papers before the next term exam.",
    ]
    return {
        "mode": "local_trajectory_preview",
        "overall_trajectory": trajectory,
        "average_percentage": avg_pct,
        "summary": summary,
        "strengths": strengths or ["Consistent overall engagement"],
        "focus_areas": focus_areas,
        "action_plan_for_parents": action_plan,
        "subject_deltas": subject_deltas,
    }


def generate_question_paper(
    school_name: str,
    board: str,
    class_name: str,
    subject_name: str,
    exam_title: str,
    topics: str | None,
    total_marks: int,
    difficulty: str,
    include_answer_key: bool,
    context_chunks: list[dict[str, Any]],
) -> dict[str, Any]:
    """
    Generate a structured CBSE-style question paper grounded in the teacher's scoped notes.
    """
    notes_context = "\n".join(f"- [{c['title']}] {c['chunk_text']}" for c in context_chunks) or "Standard CBSE NCERT syllabus."
    sys_prompt = (
        f"You are an expert {board} exam setter for {school_name}. Create a structured question paper as valid JSON "
        "with keys: instructions (array of strings), sections (array of {title, description, questions: array of "
        "{q_no, question, marks, bloom_level, answer_key}}). Ensure question marks sum EXACTLY to total_marks."
    )
    user_prompt = (
        f"Class: {class_name}\nSubject: {subject_name}\nExam Title: {exam_title}\n"
        f"Total Marks: {total_marks}\nDifficulty: {difficulty}\n"
        f"Focus Topics: {topics or 'Full covered chapters'}\n"
        f"Include Answer Key: {include_answer_key}\n\n"
        f"Teacher Uploaded Notes Context:\n{notes_context}"
    )

    gemini_raw = _call_gemini_text(sys_prompt, user_prompt, response_mime_type="application/json")
    if gemini_raw:
        try:
            parsed = json.loads(gemini_raw)
            return {
                "mode": "gemini_ai",
                "exam_title": exam_title,
                "class_name": class_name,
                "subject_name": subject_name,
                "total_marks": total_marks,
                "difficulty": difficulty,
                "instructions": parsed.get("instructions") or [],
                "sections": parsed.get("sections") or [],
                "grounded_notes_count": len(context_chunks),
            }
        except Exception:
            pass

    # Deterministic CBSE Blueprint Generator grounded in scoped notes
    topic_label = topics or (context_chunks[0]["chapter"] if context_chunks and context_chunks[0].get("chapter") else subject_name)
    mcq_count = max(2, min(6, total_marks // 8))
    mcq_marks = mcq_count * 1
    long_marks_each = 5
    long_count = max(1, (total_marks - mcq_marks) // 10)
    long_total = long_count * long_marks_each
    remaining = total_marks - mcq_marks - long_total
    short_marks_each = 2 if remaining <= 12 else 3
    short_count = max(1, remaining // short_marks_each)
    leftover = total_marks - (mcq_marks + long_total + short_count * short_marks_each)

    sections: list[dict[str, Any]] = []
    q_num = 1

    sec_a_qs = []
    for i in range(mcq_count):
        snippet = context_chunks[i % len(context_chunks)]["chunk_text"][:110] if context_chunks else topic_label
        sec_a_qs.append(
            {
                "q_no": q_num,
                "question": f"[MCQ] Based on {topic_label}: Identify the correct statement regarding — \"{snippet}...\"",
                "marks": 1,
                "bloom_level": "Remember / Understand",
                "answer_key": "Verify core definition & standard sign/formula rule from class notes." if include_answer_key else None,
            }
        )
        q_num += 1
    sections.append(
        {
            "title": "Section A — Objective / Multiple Choice Questions",
            "description": f"{mcq_count} x 1 = {mcq_marks} marks",
            "questions": sec_a_qs,
        }
    )

    sec_b_qs = []
    for i in range(short_count):
        m = short_marks_each + (leftover if i == short_count - 1 else 0)
        sec_b_qs.append(
            {
                "q_no": q_num,
                "question": f"Explain and solve a {difficulty}-level problem from {topic_label} showing step-by-step working (Sub-topic {i+1}).",
                "marks": m,
                "bloom_level": "Apply",
                "answer_key": f"1 mark for formula/concept statement, {max(1, m-1)} mark(s) for step-wise calculation." if include_answer_key else None,
            }
        )
        q_num += 1
    sections.append(
        {
            "title": "Section B — Short Answer Questions",
            "description": f"{short_count} questions totaling {short_count * short_marks_each + leftover} marks",
            "questions": sec_b_qs,
        }
    )

    sec_c_qs = []
    for i in range(long_count):
        sec_c_qs.append(
            {
                "q_no": q_num,
                "question": f"[Case Study / Long Answer] Derive and apply the key principles of {topic_label} to a multi-step {board} application scenario ({i+1}).",
                "marks": long_marks_each,
                "bloom_level": "Analyze / Evaluate",
                "answer_key": "2 marks for derivation/diagram, 2 marks for substitution/steps, 1 mark for final units/conclusion." if include_answer_key else None,
            }
        )
        q_num += 1
    sections.append(
        {
            "title": "Section C — Long Answer / Case-Based Questions",
            "description": f"{long_count} x {long_marks_each} = {long_total} marks",
            "questions": sec_c_qs,
        }
    )

    return {
        "mode": "local_blueprint_preview",
        "exam_title": exam_title,
        "class_name": class_name,
        "subject_name": subject_name,
        "total_marks": total_marks,
        "difficulty": difficulty,
        "instructions": [
            "All questions are compulsory.",
            f"Paper follows {board} {difficulty} difficulty blueprint totaling {total_marks} marks.",
            "Show clear step-by-step working wherever numerical calculations are required.",
        ],
        "sections": sections,
        "grounded_notes_count": len(context_chunks),
    }
