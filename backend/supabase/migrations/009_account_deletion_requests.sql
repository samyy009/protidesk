-- =============================================================================
-- Migration 009: Account Deletion Requests (REVIEW-ONLY — Not Executed Live)
-- =============================================================================
-- Apply in Supabase SQL Editor AFTER 007_production_lockdown.sql and
-- 008_safe_auth_signup_trigger.sql when ready to enable in-app account deletion
-- requests for Buyers and Food Partners.
-- Keeps existing RLS strictly enforced; never weakens any existing policy.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  user_email TEXT,
  role_snapshot TEXT NOT NULL CHECK (role_snapshot IN ('BUYER', 'VENDOR', 'ADMIN')),
  reason TEXT CHECK (reason IS NULL OR char_length(reason) <= 500),
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'REVIEWED', 'COMPLETED', 'CANCELLED')),
  admin_notes TEXT,
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for FK lookup, Admin queue sorting, and preventing duplicate pending requests
CREATE INDEX IF NOT EXISTS idx_account_deletion_requests_user_id
  ON public.account_deletion_requests (user_id);

CREATE INDEX IF NOT EXISTS idx_account_deletion_requests_status_created
  ON public.account_deletion_requests (status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_account_deletion_pending_user
  ON public.account_deletion_requests (user_id)
  WHERE status = 'PENDING';

-- Server-side integrity guard: non-admins cannot forge owner, email, role, or review fields
CREATE OR REPLACE FUNCTION public.guard_account_deletion_request_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_role TEXT;
  v_email TEXT;
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      SELECT u.id, UPPER(u.role), u.email
        INTO v_user_id, v_role, v_email
      FROM public.users u
      WHERE u.auth_uid = (SELECT auth.uid())
      LIMIT 1;

      IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED_PROFILE: Signed-in user profile not found.'
          USING ERRCODE = '42501';
      END IF;

      -- Always derive identity & role from public.users, ignoring client-supplied values
      NEW.user_id := v_user_id;
      NEW.role_snapshot := v_role;
      NEW.user_email := v_email;
      NEW.status := 'PENDING';
      NEW.admin_notes := NULL;
      NEW.reviewed_by := NULL;
      NEW.reviewed_at := NULL;
    ELSIF NOT (SELECT public.is_admin()) THEN
      IF NEW.user_id IS DISTINCT FROM OLD.user_id
         OR NEW.role_snapshot IS DISTINCT FROM OLD.role_snapshot
         OR NEW.user_email IS DISTINCT FROM OLD.user_email
         OR NEW.admin_notes IS DISTINCT FROM OLD.admin_notes
         OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
         OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
         OR NEW.status NOT IN ('PENDING', 'CANCELLED')
      THEN
        RAISE EXCEPTION 'FORBIDDEN_DELETION_UPDATE: Only administrators can review or complete deletion requests.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_account_deletion_request ON public.account_deletion_requests;
CREATE TRIGGER trg_guard_account_deletion_request
  BEFORE INSERT OR UPDATE ON public.account_deletion_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_account_deletion_request_write();

-- Strict Row Level Security & least-privilege grants
ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.account_deletion_requests FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE public.account_deletion_requests TO authenticated;

DROP POLICY IF EXISTS deletion_requests_select_own_or_admin ON public.account_deletion_requests;
CREATE POLICY deletion_requests_select_own_or_admin
  ON public.account_deletion_requests
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT public.current_app_user_id())
    OR (SELECT public.is_admin())
  );

DROP POLICY IF EXISTS deletion_requests_insert_own ON public.account_deletion_requests;
CREATE POLICY deletion_requests_insert_own
  ON public.account_deletion_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT public.current_app_user_id())
    AND status = 'PENDING'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
  );

DROP POLICY IF EXISTS deletion_requests_admin_update ON public.account_deletion_requests;
CREATE POLICY deletion_requests_admin_update
  ON public.account_deletion_requests
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS deletion_requests_user_cancel_own ON public.account_deletion_requests;
CREATE POLICY deletion_requests_user_cancel_own
  ON public.account_deletion_requests
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT public.current_app_user_id())
    AND status = 'PENDING'
  )
  WITH CHECK (
    user_id = (SELECT public.current_app_user_id())
    AND status = 'CANCELLED'
  );
