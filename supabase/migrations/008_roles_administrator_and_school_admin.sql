-- ============================================================================
-- EduCore Multi-Tenant School ERP & AI-Native LMS
-- Migration 008: Platform Administrator & School Admin Role Hierarchy
-- ============================================================================

-- 1. Extend user_role enum safely with 'administrator' and 'school_admin'
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'administrator';
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'school_admin';

-- 2. Update RLS helper functions so 'administrator' (platform developer super-admin)
--    has cross-tenant visibility and 'school_admin' manages their assigned school.
CREATE OR REPLACE FUNCTION public.is_platform_administrator()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND role::text = 'administrator'
          AND is_active = TRUE
    );
$$;

CREATE OR REPLACE FUNCTION public.is_school_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND role::text IN ('admin', 'school_admin', 'administrator')
          AND is_active = TRUE
    );
$$;

-- 3. Grant Platform Administrators full cross-school policies on schools & profiles
DROP POLICY IF EXISTS "schools_administrator_all" ON public.schools;
CREATE POLICY "schools_administrator_all"
    ON public.schools FOR ALL
    USING (public.is_platform_administrator())
    WITH CHECK (public.is_platform_administrator());

DROP POLICY IF EXISTS "profiles_administrator_all" ON public.profiles;
CREATE POLICY "profiles_administrator_all"
    ON public.profiles FOR ALL
    USING (public.is_platform_administrator())
    WITH CHECK (public.is_platform_administrator());
