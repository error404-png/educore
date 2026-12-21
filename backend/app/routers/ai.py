from datetime import datetime, timezone
from typing import Any, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.security import get_current_user, require_role
from app.db.queries import build_student_marks, compute_attendance_summary, get_school_info
from app.db.supabase_client import fetch_table_rows, insert_table_row
from app.schemas.common import UserContext
from app.services.ai_service import (
    analyze_student_trajectory,
    answer_scoped_doubt,
    generate_question_paper,
    generate_scoped_quiz,
)
from app.services.audit_service import record_audit_event
from app.services.pdf_service import generate_question_paper_pdf
from app.services.personal_rag_service import SUGGESTED_PROMPTS_BY_ROLE, chat_with_personal_rag
from app.services.rag_service import retrieve_scoped_chunks

router = APIRouter(prefix="/ai", tags=["AI Engine"])


class ScopedTutorRequest(BaseModel):
    subject_id: str
    question: str = Field(..., min_length=3, max_length=1000)


class CitationItem(BaseModel):
    note_id: str
    title: str
    chapter: str
    excerpt: str
    similarity: float


class ScopedTutorResponse(BaseModel):
    status: str
    model: str
    scope: dict[str, str]
    matched_notes: list[dict[str, str]]
    citations: list[CitationItem]
    answer: str


class ParentTrajectoryRequest(BaseModel):
    student_id: str


class QuestionPaperRequest(BaseModel):
    class_id: str
    subject_id: str
    exam_title: str = Field(default="Unit Test Practice Paper", min_length=3, max_length=120)
    topics: str | None = Field(default=None, max_length=300)
    total_marks: int = Field(default=40, ge=10, le=100)
    difficulty: Literal["easy", "balanced", "challenging"] = "balanced"
    include_answer_key: bool = True


@router.get("/tutor/status")
async def get_ai_tutor_status(current_user: UserContext = Depends(get_current_user)) -> dict[str, Any]:
    """Return AI engine readiness and tenant/class RAG scope metadata."""
    settings = get_settings()
    return {
        "phase": "phase_3_active",
        "model": settings.GEMINI_MODEL,
        "gemini_configured": bool(settings.GEMINI_API_KEY),
        "school_id": current_user.school_id,
        "role": current_user.role,
        "rag_isolation": "school_id + class_id + subject_id",
    }


@router.post("/tutor/ask", response_model=ScopedTutorResponse)
async def ask_scoped_tutor(
    payload: ScopedTutorRequest,
    current_user: UserContext = Depends(require_role("student")),
) -> ScopedTutorResponse:
    """
    Scoped RAG Doubt-Solver:
    Strictly resolves the student's (school_id, class_id) from active enrollment,
    verifies subject_id belongs to that class, retrieves top vector chunks, and
    answers via Gemini 2.5 Flash (or grounded local RAG fallback in dev).
    """
    settings = get_settings()
    school_id = current_user.school_id
    enrollments = fetch_table_rows(
        "student_enrollments",
        filters={"school_id": school_id, "student_id": current_user.user_id, "status": "active"},
    )
    if not enrollments:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student enrollment not found.")

    class_id = str(enrollments[0]["class_id"])
    classes = fetch_table_rows("classes", filters={"school_id": school_id, "id": class_id})
    class_name = classes[0]["name"] if classes else "Class"

    subjects = fetch_table_rows(
        "subjects",
        filters={"school_id": school_id, "class_id": class_id, "id": payload.subject_id},
    )
    if not subjects:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Requested subject is outside your enrolled class syllabus scope.",
        )

    subject_name = subjects[0]["name"]
    chunks = retrieve_scoped_chunks(
        school_id=school_id,
        class_id=class_id,
        subject_id=payload.subject_id,
        query=payload.question,
        top_k=4,
    )
    mode, answer = answer_scoped_doubt(
        subject_name=subject_name,
        class_name=class_name,
        question=payload.question,
        retrieved_chunks=chunks,
    )

    seen_notes: dict[str, dict[str, str]] = {}
    citations: list[CitationItem] = []
    for c in chunks:
        seen_notes[c["note_id"]] = {"id": c["note_id"], "title": c["title"], "chapter": c.get("chapter") or ""}
        citations.append(
            CitationItem(
                note_id=c["note_id"],
                title=c["title"],
                chapter=c.get("chapter") or "",
                excerpt=c["chunk_text"],
                similarity=c["similarity"],
            )
        )

    return ScopedTutorResponse(
        status=mode,
        model=settings.GEMINI_MODEL,
        scope={
            "school_id": school_id,
            "class_id": class_id,
            "class_name": class_name,
            "subject_id": payload.subject_id,
            "subject_name": subject_name,
        },
        matched_notes=list(seen_notes.values()),
        citations=citations,
        answer=answer,
    )


@router.post("/parent/analyze")
async def analyze_child_performance(
    payload: ParentTrajectoryRequest,
    current_user: UserContext = Depends(require_role("parent")),
) -> dict[str, Any]:
    """AI Performance & Trajectory Analyzer scoped strictly to the parent's linked children."""
    school_id = current_user.school_id
    links = fetch_table_rows(
        "parent_student_links",
        filters={"school_id": school_id, "parent_id": current_user.user_id, "student_id": payload.student_id},
    )
    if not links:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only analyze academic trajectories for your linked children.",
        )

    students = fetch_table_rows("profiles", filters={"school_id": school_id, "id": payload.student_id})
    if not students:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found.")

    enrollments = fetch_table_rows(
        "student_enrollments",
        filters={"school_id": school_id, "student_id": payload.student_id, "status": "active"},
    )
    class_name = "Class"
    if enrollments:
        classes = fetch_table_rows("classes", filters={"school_id": school_id, "id": str(enrollments[0]["class_id"])})
        if classes:
            class_name = classes[0]["name"]

    attendance = compute_attendance_summary(
        fetch_table_rows("attendance_records", filters={"school_id": school_id, "student_id": payload.student_id})
    )
    marks = build_student_marks(school_id, payload.student_id)

    analysis = analyze_student_trajectory(
        student_name=students[0]["full_name"],
        class_name=class_name,
        attendance=attendance,
        marks=marks,
    )
    analysis["student_id"] = payload.student_id
    analysis["student_name"] = students[0]["full_name"]
    return analysis


def _assert_teacher_subject_scope(current_user: UserContext, class_id: str, subject_id: str) -> tuple[str, str]:
    school_id = current_user.school_id
    if current_user.role == "teacher":
        ta = fetch_table_rows(
            "teacher_assignments",
            filters={
                "school_id": school_id,
                "teacher_id": current_user.user_id,
                "class_id": class_id,
                "subject_id": subject_id,
            },
        )
        if not ta:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not assigned to this class and subject.",
            )

    classes = fetch_table_rows("classes", filters={"school_id": school_id, "id": class_id})
    subjects = fetch_table_rows("subjects", filters={"school_id": school_id, "class_id": class_id, "id": subject_id})
    if not classes or not subjects:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Class or subject not found.")
    return classes[0]["name"], subjects[0]["name"]


@router.post("/teacher/question-paper")
async def create_ai_question_paper(
    payload: QuestionPaperRequest,
    current_user: UserContext = Depends(require_role("teacher", "admin")),
) -> dict[str, Any]:
    """Generate a CBSE-aligned question paper & answer key grounded in uploaded class notes."""
    school_id = current_user.school_id
    class_name, subject_name = _assert_teacher_subject_scope(current_user, payload.class_id, payload.subject_id)
    school = get_school_info(school_id)

    chunks = retrieve_scoped_chunks(
        school_id=school_id,
        class_id=payload.class_id,
        subject_id=payload.subject_id,
        query=payload.topics or subject_name,
        top_k=6,
    )

    return generate_question_paper(
        school_name=school.name,
        board=school.board,
        class_name=class_name,
        subject_name=subject_name,
        exam_title=payload.exam_title,
        topics=payload.topics,
        total_marks=payload.total_marks,
        difficulty=payload.difficulty,
        include_answer_key=payload.include_answer_key,
        context_chunks=chunks,
    )


@router.post("/teacher/question-paper/pdf")
async def export_ai_question_paper_pdf(
    payload: QuestionPaperRequest,
    current_user: UserContext = Depends(require_role("teacher", "admin")),
) -> Response:
    """Generate and export the AI Question Paper + Answer Key directly as a formatted PDF."""
    paper = await create_ai_question_paper(payload, current_user)
    school = get_school_info(current_user.school_id)
    pdf_bytes = generate_question_paper_pdf(school, paper)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="question-paper.pdf"'},
    )


class AssistantHistoryTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=3000)


class AssistantChatRequest(BaseModel):
    message: str = Field(..., min_length=2, max_length=1500)
    history: list[AssistantHistoryTurn] = Field(default_factory=list)


@router.get("/assistant/suggestions")
async def get_personal_assistant_suggestions(
    current_user: UserContext = Depends(get_current_user),
) -> dict[str, Any]:
    """Return role-aware starter questions for the floating Personal RAG Assistant."""
    return {
        "user_name": current_user.full_name,
        "user_role": current_user.role,
        "suggested_prompts": SUGGESTED_PROMPTS_BY_ROLE[current_user.role],
    }


@router.post("/assistant/chat")
async def chat_personal_assistant(
    payload: AssistantChatRequest,
    current_user: UserContext = Depends(get_current_user),
) -> dict[str, Any]:
    """
    Interactive Role-Scoped Personal RAG Chatbot:
    Indexes all authorized data for the currently logged-in user (Admin, Teacher,
    Parent, or Student), retrieves top matching context chunks via vector cosine
    similarity, and answers via Gemini 2.5 Flash.
    """
    return chat_with_personal_rag(
        user=current_user,
        message=payload.message,
        history=[{"role": h.role, "content": h.content} for h in payload.history],
    )


class QuizGenerateRequest(BaseModel):
    subject_id: str
    topic: str | None = Field(default=None, max_length=150)
    num_questions: int = Field(default=5, ge=3, le=5)


class QuizAnswerItem(BaseModel):
    question_id: str
    selected_index: int = Field(..., ge=0, le=3)
    correct_index: int = Field(..., ge=0, le=3)
    explanation: str = ""
    topic: str = ""


class QuizSubmitRequest(BaseModel):
    subject_id: str
    topic: str = Field(..., min_length=2, max_length=150)
    answers: list[QuizAnswerItem] = Field(..., min_length=1)


@router.post("/tutor/quiz")
async def generate_student_practice_quiz(
    payload: QuizGenerateRequest,
    current_user: UserContext = Depends(require_role("student")),
) -> dict[str, Any]:
    """Generate a scoped MCQ practice quiz strictly from the student's class & subject notes."""
    school_id = current_user.school_id
    enrollments = fetch_table_rows(
        "student_enrollments",
        filters={"school_id": school_id, "student_id": current_user.user_id, "status": "active"},
    )
    if not enrollments:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student enrollment not found.")
    class_id = str(enrollments[0]["class_id"])
    classes = fetch_table_rows("classes", filters={"school_id": school_id, "id": class_id})
    class_name = classes[0]["name"] if classes else "Class"

    subjects = fetch_table_rows(
        "subjects",
        filters={"school_id": school_id, "class_id": class_id, "id": payload.subject_id},
    )
    if not subjects:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Subject is outside your enrolled class.")
    subject_name = subjects[0]["name"]

    chunks = retrieve_scoped_chunks(
        school_id=school_id,
        class_id=class_id,
        subject_id=payload.subject_id,
        query=payload.topic or subject_name,
        top_k=5,
    )
    mode, questions = generate_scoped_quiz(
        subject_name=subject_name,
        class_name=class_name,
        topic=payload.topic,
        num_questions=payload.num_questions,
        retrieved_chunks=chunks,
    )
    return {
        "mode": mode,
        "class_name": class_name,
        "subject_id": payload.subject_id,
        "subject_name": subject_name,
        "topic": payload.topic or (questions[0]["topic"] if questions else subject_name),
        "questions": questions,
    }


@router.post("/tutor/quiz/submit")
async def submit_student_practice_quiz(
    payload: QuizSubmitRequest,
    current_user: UserContext = Depends(require_role("student")),
) -> dict[str, Any]:
    """Score a practice quiz attempt and persist subject/topic mastery progress."""
    school_id = current_user.school_id
    enrollments = fetch_table_rows(
        "student_enrollments",
        filters={"school_id": school_id, "student_id": current_user.user_id, "status": "active"},
    )
    if not enrollments:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student enrollment not found.")
    class_id = str(enrollments[0]["class_id"])

    total = len(payload.answers)
    score = sum(1 for a in payload.answers if a.selected_index == a.correct_index)
    pct = round((score / total) * 100.0, 1)

    insert_table_row(
        "quiz_attempts",
        {
            "id": str(uuid4()),
            "school_id": school_id,
            "student_id": current_user.user_id,
            "class_id": class_id,
            "subject_id": payload.subject_id,
            "topic": payload.topic.strip(),
            "score": score,
            "total_questions": total,
            "percentage": pct,
            "created_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    record_audit_event(
        school_id=school_id,
        actor=current_user,
        action="QUIZ_COMPLETED",
        entity_type="academics",
        entity_id=payload.subject_id,
        details=f"Completed AI practice quiz '{payload.topic}' ({score}/{total}, {pct}%).",
    )

    return {
        "score": score,
        "total_questions": total,
        "percentage": pct,
        "results": [
            {
                "question_id": a.question_id,
                "is_correct": a.selected_index == a.correct_index,
                "selected_index": a.selected_index,
                "correct_index": a.correct_index,
                "explanation": a.explanation,
            }
            for a in payload.answers
        ],
    }


def _build_mastery_rows(school_id: str, student_id: str) -> list[dict[str, Any]]:
    attempts = fetch_table_rows(
        "quiz_attempts",
        filters={"school_id": school_id, "student_id": student_id},
    )
    subjects = {str(s["id"]): s for s in fetch_table_rows("subjects", filters={"school_id": school_id})}
    by_sub: dict[str, list[dict[str, Any]]] = {}
    for a in attempts:
        by_sub.setdefault(str(a["subject_id"]), []).append(a)

    summary: list[dict[str, Any]] = []
    for sub_id, rows in by_sub.items():
        sub = subjects.get(sub_id, {})
        avg_pct = round(sum(float(r["percentage"]) for r in rows) / len(rows), 1)
        latest = sorted(rows, key=lambda r: str(r["created_at"]), reverse=True)[0]
        summary.append(
            {
                "subject_id": sub_id,
                "subject_name": sub.get("name", "Subject"),
                "subject_code": sub.get("code", "SUB"),
                "attempts_count": len(rows),
                "average_pct": avg_pct,
                "latest_topic": latest["topic"],
                "latest_pct": float(latest["percentage"]),
            }
        )
    return sorted(summary, key=lambda x: x["average_pct"], reverse=True)


@router.get("/tutor/mastery")
async def get_student_quiz_mastery(
    current_user: UserContext = Depends(require_role("student")),
) -> list[dict[str, Any]]:
    """Return subject-wise AI practice quiz mastery for the logged-in student."""
    return _build_mastery_rows(current_user.school_id, current_user.user_id)


@router.get("/parent/mastery")
async def get_child_quiz_mastery(
    student_id: str = Query(...),
    current_user: UserContext = Depends(require_role("parent")),
) -> list[dict[str, Any]]:
    """Return subject-wise AI practice quiz mastery for a parent's linked child."""
    links = fetch_table_rows(
        "parent_student_links",
        filters={"school_id": current_user.school_id, "parent_id": current_user.user_id, "student_id": student_id},
    )
    if not links:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Student is not linked to your parent profile.")
    return _build_mastery_rows(current_user.school_id, student_id)
