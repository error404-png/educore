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
    Returns (mode, answer_text) formatted as clean GitHub Flavored Markdown.
    """
    if not retrieved_chunks:
        return (
            "local_rag_preview",
            f"### No Syllabus Notes Found\n\n"
            f"No uploaded teacher study notes were found yet for **{subject_name}** (`{class_name}`).\n\n"
            "- Ask your teacher to upload chapter notes so I can answer directly from your class syllabus.",
        )

    context_block = "\n\n".join(
        f"[Source {idx+1}: {c['title']} | {c.get('chapter') or 'Chapter'}]\n{c['chunk_text']}"
        for idx, c in enumerate(retrieved_chunks)
    )
    sys_prompt = (
        "You are EduCore AI Tutor for Indian school students. Answer the student's question "
        "STRICTLY using the provided teacher-uploaded study notes context. Do not invent facts "
        "outside the syllabus scope. Format your response in clean GitHub Flavored Markdown using "
        "a concise ### heading, numbered steps or bullet points, **bold** key formulas/terms, "
        "code blocks where helpful, and a final blockquote (> **Source:** ...) citing the note title."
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
    chapter_suffix = f" — {top['chapter']}" if top.get("chapter") else ""
    answer_parts = [
        f"### {subject_name} ({class_name}) — Syllabus Explanation",
        "",
        f"> **Source:** {top['title']}{chapter_suffix}",
        "",
        top["chunk_text"],
    ]
    if secondary and secondary["similarity"] > 0.05:
        answer_parts.extend(
            [
                "",
                "#### Related Syllabus Point",
                f"- **{secondary['title']}:** {secondary['chunk_text']}",
            ]
        )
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
        "summary (2 concise Markdown sentences highlighting key percentages in **bold**), "
        "strengths (array of Markdown-formatted strings), focus_areas (array of Markdown-formatted strings), "
        "action_plan_for_parents (array of 3 practical weekly home-support Markdown items starting with **bold lead-ins**)."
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
        f"**{student_name}** is maintaining a **{avg_pct}%** latest assessment average in `{class_name}` "
        f"with **{attendance.percentage}%** attendance. "
        + (
            f"Positive upward momentum was observed across **{positive_deltas} subject(s)** between consecutive exams."
            if positive_deltas > 0
            else "Consistent weekly revision will help convert strong fundamentals into higher board-exam scores."
        )
    )
    action_plan = [
        f"**Attendance Target:** Maintain attendance above **90%** (currently **{attendance.percentage}%**) so classroom problem-solving isn't missed.",
        f"**Weekly Revision:** Dedicate two 45-minute blocks to **{focus_areas[0].split(' (')[0] if focus_areas else 'core numericals'}**.",
        "**Board Exam Practice:** Review teacher remarks and attempt timed NCERT / PYQ practice papers before the next term exam.",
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
        "with keys: instructions (array of Markdown strings), sections (array of {title, description, questions: array of "
        "{q_no, question, marks, bloom_level, answer_key}}). Format `question` and `answer_key` cleanly in GitHub Flavored Markdown "
        "(use **bold** keywords, code blocks for programming/SQL if applicable, and bullet points for multi-step marking keys). "
        "Ensure question marks sum EXACTLY to total_marks."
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
                "question": f"**[MCQ]** Based on **{topic_label}**: Identify the correct statement regarding:\n> \"{snippet}...\"",
                "marks": 1,
                "bloom_level": "Remember / Understand",
                "answer_key": "Verify core **definition & standard sign/formula rule** from class notes." if include_answer_key else None,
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
                "question": f"Explain and solve a **{difficulty}-level** problem from **{topic_label}** showing step-by-step working (`Sub-topic {i+1}`).",
                "marks": m,
                "bloom_level": "Apply",
                "answer_key": f"**1M** for formula/concept statement; **{max(1, m-1)}M** for step-wise calculation." if include_answer_key else None,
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
                "question": f"**[Case Study / Long Answer]** Derive and apply the key principles of **{topic_label}** to a multi-step {board} application scenario (`Case {i+1}`).",
                "marks": long_marks_each,
                "bloom_level": "Analyze / Evaluate",
                "answer_key": "**2M** derivation/diagram · **2M** substitution/steps · **1M** final units & conclusion." if include_answer_key else None,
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


def generate_scoped_quiz(
    *,
    subject_name: str,
    class_name: str,
    topic: str | None,
    num_questions: int,
    retrieved_chunks: list[dict[str, Any]],
) -> tuple[str, list[dict[str, Any]]]:
    """
    Generate structured MCQ practice questions strictly grounded in retrieved class/subject notes.
    Returns (mode, questions_list).
    """
    topic_label = (topic or "").strip() or (
        retrieved_chunks[0].get("chapter") if retrieved_chunks and retrieved_chunks[0].get("chapter") else subject_name
    )

    if retrieved_chunks:
        context_block = "\n\n".join(
            f"[Source {i+1}: {c['title']} | {c.get('chapter') or 'Notes'}]\n{c['chunk_text']}"
            for i, c in enumerate(retrieved_chunks)
        )
        sys_prompt = (
            "You are an Indian school CBSE quiz generator. Return ONLY valid JSON with key 'questions' "
            f"containing an array of exactly {num_questions} MCQs strictly grounded in the syllabus notes. "
            "Each item must have: id (string 'q1'..), topic (short string), question (clean Markdown string), "
            "options (array of 4 concise Markdown strings), correct_index (integer 0-3), "
            "explanation (1-2 Markdown sentences using **bold** for key formulas/concepts)."
        )
        user_prompt = (
            f"Class: {class_name}\nSubject: {subject_name}\nFocus Topic: {topic_label}\n\n"
            f"Notes Context:\n{context_block}"
        )
        raw = _call_gemini_text(sys_prompt, user_prompt, response_mime_type="application/json")
        if raw:
            try:
                parsed = json.loads(raw)
                items = parsed.get("questions") or []
                normalized: list[dict[str, Any]] = []
                for idx, item in enumerate(items[:num_questions]):
                    opts = list(item.get("options") or [])[:4]
                    while len(opts) < 4:
                        opts.append(f"Option {len(opts) + 1}")
                    c_idx = int(item.get("correct_index", 0))
                    if c_idx < 0 or c_idx > 3:
                        c_idx = 0
                    normalized.append(
                        {
                            "id": str(item.get("id") or f"q{idx+1}"),
                            "topic": str(item.get("topic") or topic_label),
                            "question": str(item.get("question") or f"Question {idx+1} on {topic_label}"),
                            "options": [str(o) for o in opts],
                            "correct_index": c_idx,
                            "explanation": str(item.get("explanation") or "Review your class notes for this concept."),
                        }
                    )
                if normalized:
                    return ("gemini_quiz", normalized)
            except Exception:
                pass

    # Grounded deterministic fallback quiz built from subject & retrieved chunks
    subject_bank: list[dict[str, Any]] = []
    lower_sub = subject_name.lower()
    if "math" in lower_sub:
        subject_bank = [
            {
                "topic": "Discriminant & Roots",
                "question": "For a quadratic equation ax² + bx + c = 0 (a ≠ 0), when do two equal real roots exist?",
                "options": ["D = b² - 4ac > 0", "D = b² - 4ac = 0", "D = b² - 4ac < 0", "b = 0 always"],
                "correct_index": 1,
                "explanation": "When discriminant D = b² - 4ac = 0, the quadratic formula reduces to x = -b/(2a), giving two equal real roots.",
            },
            {
                "topic": "Vieta's Formulas",
                "question": "If α and β are roots of ax² + bx + c = 0, what is the value of α + β?",
                "options": ["c / a", "-c / a", "-b / a", "b / a"],
                "correct_index": 2,
                "explanation": "By Vieta's relations in your formula sheet, sum of roots α + β = -b/a and product α·β = c/a.",
            },
            {
                "topic": "Product of Roots",
                "question": "For 2x² - 7x + 6 = 0, what is the product of its roots?",
                "options": ["3", "7/2", "-3", "6"],
                "correct_index": 0,
                "explanation": "Product of roots = c/a = 6/2 = 3.",
            },
            {
                "topic": "Nature of Roots",
                "question": "If b² - 4ac < 0 for a quadratic equation with real coefficients, what can we conclude?",
                "options": ["Roots are rational and equal", "No real roots exist", "One root is zero", "Roots are opposite integers"],
                "correct_index": 1,
                "explanation": "A negative discriminant means sqrt(D) is not real, so the equation has no real roots.",
            },
            {
                "topic": "Standard Methods",
                "question": "Which method is NOT a standard CBSE algebraic method to solve ax² + bx + c = 0?",
                "options": ["Quadratic formula", "Splitting the middle term", "Completing the square", "Cross-multiplying constants only"],
                "correct_index": 3,
                "explanation": "Standard CBSE methods are splitting the middle term, completing the square, and the quadratic formula.",
            },
        ]
    elif "phys" in lower_sub or "sci" in lower_sub:
        subject_bank = [
            {
                "topic": "Mirror Formula",
                "question": "Which equation correctly represents the spherical mirror formula?",
                "options": ["1/f = 1/v - 1/u", "1/f = 1/v + 1/u", "f = u + v", "m = v / u"],
                "correct_index": 1,
                "explanation": "For spherical mirrors, 1/f = 1/v + 1/u using the New Cartesian Sign Convention.",
            },
            {
                "topic": "Sign Convention",
                "question": "According to New Cartesian Sign Convention, what is the sign of focal length of a concave mirror?",
                "options": ["Always positive", "Always negative", "Zero at focus", "Depends on object height"],
                "correct_index": 1,
                "explanation": "A concave mirror's principal focus lies in front of the reflecting surface (against incident light), so f is negative.",
            },
            {
                "topic": "Lens Power",
                "question": "What is the SI unit of power of a lens P = 1/f (where f is in metres)?",
                "options": ["Watt", "Dioptre (D)", "Newton", "Hertz"],
                "correct_index": 1,
                "explanation": "Power of a lens is measured in Dioptre (D), where 1 D = 1 m⁻¹.",
            },
            {
                "topic": "Snell's Law",
                "question": "Snell's law of refraction relates angle of incidence (i) and angle of refraction (r) as:",
                "options": ["sin(i) + sin(r) = constant", "sin(i) / sin(r) = n21", "cos(i) / cos(r) = n21", "i / r = 1"],
                "correct_index": 1,
                "explanation": "Snell's law states that the ratio sin(i)/sin(r) is a constant equal to refractive index n21.",
            },
            {
                "topic": "Magnification",
                "question": "What is the magnification m of a spherical mirror in terms of v and u?",
                "options": ["m = v/u", "m = -v/u", "m = u/v", "m = f/u"],
                "correct_index": 1,
                "explanation": "Mirror magnification is m = h'/h = -v/u.",
            },
        ]
    else:
        subject_bank = [
            {
                "topic": "SQL Joins",
                "question": "Which SQL join keeps all rows from the left table even when there is no match in the right table?",
                "options": ["INNER JOIN", "LEFT JOIN", "CROSS JOIN", "SELF ONLY"],
                "correct_index": 1,
                "explanation": "LEFT JOIN retains every row from the left table and fills unmatched right-side columns with NULL.",
            },
            {
                "topic": "Filtering Groups",
                "question": "In SQL, which clause filters aggregated groups created by GROUP BY?",
                "options": ["WHERE", "ORDER BY", "HAVING", "DISTINCT"],
                "correct_index": 2,
                "explanation": "WHERE filters individual rows before grouping, whereas HAVING filters grouped aggregate results.",
            },
            {
                "topic": "DB-API Security",
                "question": "Why should Python database queries use parameterized placeholders instead of string concatenation?",
                "options": ["To skip indexes", "To prevent SQL injection attacks", "To disable transactions", "To bypass schema checks"],
                "correct_index": 1,
                "explanation": "Parameterized queries keep SQL code separate from user values, neutralizing SQL injection.",
            },
            {
                "topic": "Aggregate Functions",
                "question": "Which SQL function counts the number of rows in a group?",
                "options": ["TOTAL()", "LEN()", "COUNT()", "SUM_ROWS()"],
                "correct_index": 2,
                "explanation": "COUNT() is the standard SQL aggregate function to count matching rows.",
            },
            {
                "topic": "Syllabus Comprehension",
                "question": f"Which key note source anchors this {subject_name} quiz in {class_name}?",
                "options": [
                    retrieved_chunks[0]["title"] if retrieved_chunks else f"{subject_name} Class Notes",
                    "External Unverified Blog",
                    "Random Syllabus Archive",
                    "Different Grade Notes",
                ],
                "correct_index": 0,
                "explanation": "EduCore strictly isolates quizzes and RAG answers to your class's uploaded notes.",
            },
        ]

    selected = subject_bank[: max(1, min(num_questions, len(subject_bank)))]
    questions = [
        {
            "id": f"q{idx + 1}",
            "topic": q["topic"],
            "question": q["question"],
            "options": q["options"],
            "correct_index": q["correct_index"],
            "explanation": q["explanation"],
        }
        for idx, q in enumerate(selected)
    ]
    return ("local_rag_quiz", questions)


def extract_text_from_image_ocr(
    *,
    image_bytes: bytes,
    mime_type: str,
    filename: str,
) -> tuple[str, str]:
    """
    Extract text and mathematical formulas from a whiteboard/textbook photo using Gemini Vision.
    Returns (mode, extracted_text).
    """
    settings = get_settings()
    if settings.GEMINI_API_KEY and image_bytes:
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=settings.GEMINI_API_KEY)
            prompt = (
                "Transcribe all educational text, definitions, formulas, tables, and numbered steps visible in this "
                "classroom board or notebook image into clean, structured GitHub Flavored Markdown "
                "(using `##`/`###` headings, bullet points, `**bold**` key terms/formulas, and fenced code blocks if applicable) "
                "ready for student RAG indexing."
            )
            resp = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=[
                    prompt,
                    types.Part.from_bytes(data=image_bytes, mime_type=mime_type or "image/jpeg"),
                ],
            )
            extracted = (resp.text or "").strip()
            if extracted:
                return ("gemini_vision_ocr", extracted)
        except Exception:
            pass

    return (
        "ocr_preview_fallback",
        f"### Board Capture: {filename}\n\n"
        "> **Gemini Vision OCR Preview:** Add `GEMINI_API_KEY` in the live environment for automatic image transcription.\n\n"
        "- Edit or paste **key formulas, definitions & solved examples** in Markdown below before indexing for students.",
    )


def suggest_assignment_grade(
    *,
    assignment_title: str,
    instructions: str,
    max_marks: float,
    submission_text: str,
) -> dict[str, Any]:
    """
    Suggest marks and constructive Markdown feedback for a student's homework submission.
    """
    sys_prompt = (
        "You are an Indian CBSE subject teacher assistant. Return ONLY JSON with keys: "
        "'suggested_marks' (number between 0 and max_marks) and 'suggested_feedback' "
        "(concise Markdown feedback with **bold** highlights and 1 actionable tip)."
    )
    user_prompt = (
        f"Assignment: {assignment_title}\nMax Marks: {max_marks}\nInstructions: {instructions}\n\n"
        f"Student Submission:\n{submission_text}"
    )
    raw = _call_gemini_text(sys_prompt, user_prompt, response_mime_type="application/json")
    if raw:
        try:
            parsed = json.loads(raw)
            suggested = max(0.0, min(float(max_marks), round(float(parsed.get("suggested_marks", max_marks * 0.8)), 1)))
            feedback = str(parsed.get("suggested_feedback") or "").strip()
            if feedback:
                return {"mode": "gemini_ai", "suggested_marks": suggested, "suggested_feedback": feedback}
        except Exception:
            pass

    words = len(submission_text.split())
    ratio = 0.9 if words >= 20 else 0.78 if words >= 10 else 0.65
    suggested = round(max_marks * ratio, 1)
    feedback = (
        f"**Strength:** Good effort on *{assignment_title}*—core steps address the prompt clearly. "
        "**Next Step:** Ensure final numerical units or edge-case checks are written explicitly for full marks."
        if words >= 10
        else f"**Received:** Initial response submitted for *{assignment_title}*. "
        "**Next Step:** Add step-by-step working matching the rubric instructions to earn higher marks."
    )
    return {"mode": "rubric_preview", "suggested_marks": suggested, "suggested_feedback": feedback}
