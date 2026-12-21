"""Phase 3 end-to-end Scoped RAG, Gemini AI service, and RBAC verification suite."""

import json
from uuid import uuid4

from app.db.supabase_client import (
    CLASS_10A_ID,
    SCHOOL_ID,
    STUDENT_1_ID,
    STUDENT_3_ID,
    SUB_9_MATH,
    SUB_10_MATH,
    SUB_10_PHY,
)
from app.main import app
from app.services.rag_service import retrieve_scoped_chunks


def call_asgi(
    method: str,
    path: str,
    headers: dict[str, str] | None = None,
    json_body: dict | None = None,
    raw_body: bytes | None = None,
):
    raw_headers = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    if json_body is not None:
        body_bytes = json.dumps(json_body).encode()
        raw_headers.append((b"content-type", b"application/json"))
        raw_headers.append((b"content-length", str(len(body_bytes)).encode()))
    elif raw_body is not None:
        body_bytes = raw_body
        raw_headers.append((b"content-length", str(len(body_bytes)).encode()))
    else:
        body_bytes = b""

    path_only, _, qs = path.partition("?")
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": path_only,
        "raw_path": path_only.encode(),
        "query_string": qs.encode(),
        "headers": raw_headers,
        "server": ("testserver", 80),
        "client": ("127.0.0.1", 50000),
    }
    sent = False

    async def receive():
        nonlocal sent
        if not sent:
            sent = True
            return {"type": "http.request", "body": body_bytes, "more_body": False}
        return {"type": "http.disconnect"}

    status_code, ctype, chunks = None, None, []

    async def send(msg):
        nonlocal status_code, ctype
        if msg["type"] == "http.response.start":
            status_code = msg["status"]
            for k, v in msg.get("headers", []):
                if k == b"content-type":
                    ctype = v.decode()
        elif msg["type"] == "http.response.body":
            chunks.append(msg.get("body", b""))

    coro = app(scope, receive, send)
    while True:
        try:
            coro.send(None)
        except StopIteration:
            break

    raw = b"".join(chunks)
    parsed = json.loads(raw) if (raw and ctype and "json" in ctype) else raw
    return status_code, ctype, parsed


def _encode_multipart(fields: dict[str, str]) -> tuple[bytes, str]:
    boundary = f"----EduCoreBoundary{uuid4().hex}"
    parts: list[bytes] = []
    for k, v in fields.items():
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode("utf-8")
        )
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def main() -> None:
    # 1. Strict RAG vector isolation check
    math_chunks = retrieve_scoped_chunks(SCHOOL_ID, CLASS_10A_ID, SUB_10_MATH, "remainder theorem mirror formula", top_k=5)
    assert all("Remainder Theorem" not in c["title"] and "Mirror" not in c["chunk_text"] for c in math_chunks)
    print("1. SCOPED RAG ISOLATION -> OK (", len(math_chunks), "10-A Math chunks only)")

    # 2. Teacher uploads & indexes new note via multipart form -> Student retrieves it
    body_bytes, content_type = _encode_multipart(
        {
            "class_id": CLASS_10A_ID,
            "subject_id": SUB_10_MATH,
            "title": "Arithmetic Progressions Master Notes",
            "chapter": "Chapter 5: AP",
            "content_text": (
                "An Arithmetic Progression (AP) has nth term a_n = a + (n - 1) * d where a is the first term "
                "and d is the common difference. Sum of first n terms is S_n = (n / 2) * (2a + (n - 1)d)."
            ),
        }
    )
    code, _, up_res = call_asgi(
        "POST",
        "/api/v1/academics/notes/upload",
        {"X-Dev-Role": "teacher", "Content-Type": content_type},
        raw_body=body_bytes,
    )
    assert code == 201 and up_res["chunks_indexed"] >= 1, (code, up_res)
    print("2. NOTE UPLOAD & INDEXING ->", up_res)

    code, _, tutor_res = call_asgi(
        "POST",
        "/api/v1/ai/tutor/ask",
        {"X-Dev-Role": "student"},
        {"subject_id": SUB_10_MATH, "question": "What is the nth term formula in Arithmetic Progression AP?"},
    )
    assert code == 200 and "a + (n - 1)" in tutor_res["answer"], (code, tutor_res)
    print("3. STUDENT RAG TUTOR ->", tutor_res["status"], "citations:", len(tutor_res["citations"]))

    # 4. Student cross-class subject scope blocked (403)
    code, _, _ = call_asgi(
        "POST",
        "/api/v1/ai/tutor/ask",
        {"X-Dev-Role": "student"},
        {"subject_id": SUB_9_MATH, "question": "Explain polynomials"},
    )
    assert code == 403, f"Expected 403 for Grade 9 subject requested by Grade 10 student, got {code}"
    print("4. STUDENT CROSS-CLASS SCOPE GUARD -> 403")

    # 5. Parent AI Trajectory Analyzer + unlinked child guard (403)
    code, _, traj = call_asgi(
        "POST",
        "/api/v1/ai/parent/analyze",
        {"X-Dev-Role": "parent"},
        {"student_id": STUDENT_1_ID},
    )
    assert code == 200 and len(traj["subject_deltas"]) == 4 and len(traj["action_plan_for_parents"]) == 3, (code, traj)
    code, _, _ = call_asgi(
        "POST",
        "/api/v1/ai/parent/analyze",
        {"X-Dev-Role": "parent"},
        {"student_id": STUDENT_3_ID},
    )
    assert code == 403, f"Expected 403 for unlinked student, got {code}"
    print("5. PARENT AI TRAJECTORY ANALYZER ->", traj["overall_trajectory"], traj["average_percentage"])

    # 6. Teacher AI Question Paper Generator + exact marks sum + subject RBAC + PDF export
    paper_payload = {
        "class_id": CLASS_10A_ID,
        "subject_id": SUB_10_MATH,
        "exam_title": "CBSE Class 10 Algebra Test",
        "topics": "Quadratic Equations & AP",
        "total_marks": 40,
        "difficulty": "balanced",
        "include_answer_key": True,
    }
    code, _, paper = call_asgi("POST", "/api/v1/ai/teacher/question-paper", {"X-Dev-Role": "teacher"}, paper_payload)
    assert code == 200, (code, paper)
    summed = sum(q["marks"] for sec in paper["sections"] for q in sec["questions"])
    assert summed == 40, f"Expected total marks 40, got {summed}"

    code, _, _ = call_asgi(
        "POST",
        "/api/v1/ai/teacher/question-paper",
        {"X-Dev-Role": "teacher"},
        {**paper_payload, "subject_id": SUB_10_PHY},
    )
    assert code == 403, f"Expected 403 for unassigned subject, got {code}"

    code, ctype, pdf_bytes = call_asgi(
        "POST",
        "/api/v1/ai/teacher/question-paper/pdf",
        {"X-Dev-Role": "teacher"},
        paper_payload,
    )
    assert code == 200 and ctype == "application/pdf" and pdf_bytes.startswith(b"%PDF-"), (code, ctype)
    print("6. AI QUESTION PAPER + PDF ->", summed, "marks,", len(pdf_bytes), "bytes")
    print("ALL PHASE 3 AI CHECKS PASSED!")


if __name__ == "__main__":
    main()
