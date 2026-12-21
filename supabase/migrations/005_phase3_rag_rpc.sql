-- ============================================================================
-- EduCore Multi-Tenant School ERP & AI-Native LMS
-- Migration 005: Scoped pgvector Similarity Search RPC
-- ============================================================================

-- Strict multi-tenant + class + subject scoped vector similarity retrieval.
-- Caller must supply school_id, class_id, and subject_id; cross-tenant or
-- cross-class leakage is prevented both by the WHERE clause and RLS.
CREATE OR REPLACE FUNCTION public.match_note_embeddings(
    p_school_id UUID,
    p_class_id UUID,
    p_subject_id UUID,
    p_query_embedding VECTOR(768),
    p_match_count INTEGER DEFAULT 4
)
RETURNS TABLE (
    id UUID,
    note_id UUID,
    chunk_index INTEGER,
    chunk_text TEXT,
    metadata JSONB,
    similarity FLOAT
)
LANGUAGE sql
STABLE
AS $$
    SELECT
        ne.id,
        ne.note_id,
        ne.chunk_index,
        ne.chunk_text,
        ne.metadata,
        1 - (ne.embedding <=> p_query_embedding) AS similarity
    FROM public.note_embeddings ne
    WHERE ne.school_id = p_school_id
      AND ne.class_id = p_class_id
      AND ne.subject_id = p_subject_id
    ORDER BY ne.embedding <=> p_query_embedding
    LIMIT GREATEST(1, LEAST(p_match_count, 12));
$$;
