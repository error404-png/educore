import hashlib
import math
import re
from io import BytesIO
from typing import Any
from uuid import uuid4

from pypdf import PdfReader

from app.core.config import get_settings
from app.db.supabase_client import (
    CLASS_9B_ID,
    CLASS_10A_ID,
    SCHOOL_ID,
    SEED_STORE,
    SUB_9_MATH,
    SUB_10_CS,
    SUB_10_MATH,
    SUB_10_PHY,
    fetch_table_rows,
    get_supabase_admin_client,
    insert_table_row,
)

EMBEDDING_DIM = 768


def _local_hashed_embedding(text: str) -> list[float]:
    """
    Deterministic 768-dim L2-normalized token+trigram embedding used when GEMINI_API_KEY
    is not configured in local development.
    """
    vec = [0.0] * EMBEDDING_DIM
    normalized = re.sub(r"[^a-z0-9\s]", " ", text.lower())
    tokens = [t for t in normalized.split() if len(t) >= 2]
    if not tokens:
        vec[0] = 1.0
        return vec

    features: list[tuple[str, float]] = []
    for tok in tokens:
        features.append((f"w:{tok}", 2.0))
        if len(tok) >= 4:
            for i in range(len(tok) - 2):
                features.append((f"g:{tok[i:i+3]}", 0.5))

    for feat, weight in features:
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        idx = int.from_bytes(digest[:4], "little") % EMBEDDING_DIM
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign * weight

    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]


def compute_embedding(text: str) -> list[float]:
    """Generate a 768-dim embedding via Gemini text-embedding-004 or local fallback."""
    settings = get_settings()
    if settings.GEMINI_API_KEY:
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=settings.GEMINI_API_KEY)
            resp = client.models.embed_content(
                model="text-embedding-004",
                contents=text,
                config=types.EmbedContentConfig(output_dimensionality=EMBEDDING_DIM),
            )
            if resp.embeddings and resp.embeddings[0].values:
                return list(resp.embeddings[0].values)
        except Exception:
            # Fall back to deterministic embedding if Gemini quota/network fails in dev
            pass
    return _local_hashed_embedding(text)


def cosine_similarity(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(y * y for y in b)) or 1.0
    return dot / (na * nb)


def chunk_text(text: str, max_chars: int = 550, overlap: int = 90) -> list[str]:
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return []
    if len(cleaned) <= max_chars:
        return [cleaned]

    chunks: list[str] = []
    start = 0
    while start < len(cleaned):
        end = min(start + max_chars, len(cleaned))
        if end < len(cleaned):
            split_at = cleaned.rfind(". ", start, end)
            if split_at > start + 150:
                end = split_at + 1
        chunk = cleaned[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= len(cleaned):
            break
        start = max(end - overlap, start + 1)
    return chunks


def extract_text_from_upload(filename: str, content: bytes) -> str:
    lower = filename.lower()
    if lower.endswith(".pdf"):
        reader = PdfReader(BytesIO(content))
        pages = [page.extract_text() or "" for page in reader.pages]
        return "\n\n".join(p.strip() for p in pages if p.strip())
    return content.decode("utf-8", errors="ignore").strip()


def index_note_chunks(
    school_id: str,
    class_id: str,
    subject_id: str,
    note_id: str,
    title: str,
    chapter: str | None,
    raw_text: str,
) -> int:
    """Chunk text, compute 768-dim vectors, and store scoped note_embeddings rows."""
    chunks = chunk_text(raw_text)
    for idx, text_chunk in enumerate(chunks):
        embedding = compute_embedding(text_chunk)
        insert_table_row(
            "note_embeddings",
            {
                "id": str(uuid4()),
                "school_id": school_id,
                "class_id": class_id,
                "subject_id": subject_id,
                "note_id": note_id,
                "chunk_index": idx,
                "chunk_text": text_chunk,
                "token_count": len(text_chunk.split()),
                "embedding": embedding,
                "metadata": {"title": title, "chapter": chapter or ""},
            },
        )
    return len(chunks)


def retrieve_scoped_chunks(
    school_id: str,
    class_id: str,
    subject_id: str,
    query: str,
    top_k: int = 4,
) -> list[dict[str, Any]]:
    """
    Strictly retrieve note chunks filtered by (school_id, class_id, subject_id).
    Never leaks content across schools, grades, or subjects.
    """
    query_vec = compute_embedding(query)
    client = get_supabase_admin_client()

    if client is not None:
        resp = client.rpc(
            "match_note_embeddings",
            {
                "p_school_id": school_id,
                "p_class_id": class_id,
                "p_subject_id": subject_id,
                "p_query_embedding": query_vec,
                "p_match_count": top_k,
            },
        ).execute()
        rows = list(resp.data or [])
        if rows:
            notes_map = {
                str(n["id"]): n
                for n in fetch_table_rows(
                    "study_notes",
                    filters={"school_id": school_id, "class_id": class_id, "subject_id": subject_id},
                )
            }
            return [
                {
                    "note_id": str(r["note_id"]),
                    "title": (r.get("metadata") or {}).get("title") or notes_map.get(str(r["note_id"]), {}).get("title", "Study Note"),
                    "chapter": (r.get("metadata") or {}).get("chapter") or notes_map.get(str(r["note_id"]), {}).get("chapter", ""),
                    "chunk_text": r["chunk_text"],
                    "similarity": round(float(r.get("similarity", 0.0)), 3),
                }
                for r in rows
            ]

    # Seed fallback / local cosine ranking strictly scoped to (school_id, class_id, subject_id)
    notes_map = {
        str(n["id"]): n
        for n in fetch_table_rows(
            "study_notes",
            filters={"school_id": school_id, "class_id": class_id, "subject_id": subject_id},
        )
    }
    scoped_embeddings = [
        e
        for e in SEED_STORE.get("note_embeddings", [])
        if e["school_id"] == school_id and e["class_id"] == class_id and e["subject_id"] == subject_id
    ]

    scored: list[tuple[float, dict[str, Any]]] = []
    for emb in scoped_embeddings:
        sim = cosine_similarity(query_vec, emb["embedding"])
        note = notes_map.get(str(emb["note_id"]), {})
        meta = emb.get("metadata") or {}
        scored.append(
            (
                sim,
                {
                    "note_id": str(emb["note_id"]),
                    "title": meta.get("title") or note.get("title", "Study Note"),
                    "chapter": meta.get("chapter") or note.get("chapter", ""),
                    "chunk_text": emb["chunk_text"],
                    "similarity": round(float(sim), 3),
                },
            )
        )

    scored.sort(key=lambda item: item[0], reverse=True)
    return [item[1] for item in scored[:top_k]]


def _seed_initial_note_embeddings() -> None:
    if SEED_STORE.get("note_embeddings"):
        return

    seed_chunks = [
        (
            "sn1",
            CLASS_10A_ID,
            SUB_10_MATH,
            "Quadratic Equations - Formula Sheet & Proofs",
            "Chapter 4: Quadratic Equations",
            "Standard form of a quadratic equation is ax^2 + bx + c = 0 where a != 0. The quadratic formula is x = (-b +/- sqrt(b^2 - 4ac)) / (2a). The discriminant D = b^2 - 4ac determines the nature of roots: if D > 0, two distinct real roots exist; if D = 0, two equal real roots exist (x = -b/2a); if D < 0, no real roots exist.",
        ),
        (
            "sn1",
            CLASS_10A_ID,
            SUB_10_MATH,
            "Quadratic Equations - Formula Sheet & Proofs",
            "Chapter 4: Quadratic Equations",
            "Sum and product of roots: For alpha and beta as roots of ax^2 + bx + c = 0, sum alpha + beta = -b/a and product alpha * beta = c/a. Factorization by splitting the middle term and completing the square are standard CBSE board methods.",
        ),
        (
            "sn2",
            CLASS_10A_ID,
            SUB_10_PHY,
            "Light: Reflection & Refraction Ray Diagrams",
            "Chapter 9: Optics",
            "Mirror formula is 1/f = 1/v + 1/u where f is focal length, v is image distance, and u is object distance following the New Cartesian Sign Convention. Magnification m = h'/h = -v/u. A concave mirror has negative focal length while a convex mirror has positive focal length.",
        ),
        (
            "sn2",
            CLASS_10A_ID,
            SUB_10_PHY,
            "Light: Reflection & Refraction Ray Diagrams",
            "Chapter 9: Optics",
            "Snell's law of refraction states sin(i) / sin(r) = n21 (constant). Lens formula is 1/f = 1/v - 1/u and power of a lens P = 1/f (in meters) measured in Dioptre (D). Convex lenses have positive power; concave lenses have negative power.",
        ),
        (
            "sn3",
            CLASS_10A_ID,
            SUB_10_CS,
            "SQL Joins & Python Connectivity Guide",
            "Unit 3: Database Management",
            "In SQL, INNER JOIN returns matching rows from both tables on the join key, while LEFT JOIN retains all rows from the left table. GROUP BY aggregates rows using COUNT, SUM, AVG, MAX, MIN, and HAVING filters grouped results after aggregation.",
        ),
        (
            "sn3",
            CLASS_10A_ID,
            SUB_10_CS,
            "SQL Joins & Python Connectivity Guide",
            "Unit 3: Database Management",
            "Always use parameterized SQL queries in Python DB-API (cursor.execute(sql, params)) instead of string concatenation to prevent SQL injection attacks and handle quoting safely.",
        ),
        (
            "sn4",
            CLASS_9B_ID,
            SUB_9_MATH,
            "Polynomials & Remainder Theorem Notes",
            "Chapter 2: Polynomials",
            "Remainder Theorem: If polynomial p(x) of degree >= 1 is divided by linear polynomial (x - a), the remainder is p(a). Factor Theorem: (x - a) is a factor of p(x) if and only if p(a) = 0.",
        ),
    ]

    SEED_STORE["note_embeddings"] = []
    for idx, (note_id, class_id, subject_id, title, chapter, text_chunk) in enumerate(seed_chunks):
        SEED_STORE["note_embeddings"].append(
            {
                "id": f"ne-seed-{idx+1}",
                "school_id": SCHOOL_ID,
                "class_id": class_id,
                "subject_id": subject_id,
                "note_id": note_id,
                "chunk_index": idx,
                "chunk_text": text_chunk,
                "token_count": len(text_chunk.split()),
                "embedding": _local_hashed_embedding(text_chunk),
                "metadata": {"title": title, "chapter": chapter},
            }
        )


_seed_initial_note_embeddings()
