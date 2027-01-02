-- ProtiDesk Migration 008: Resilient & Secure Auth Signup Trigger (Fixes SQLSTATE 23505)
-- Run in Supabase Dashboard -> SQL Editor. Safe & idempotent.
--
-- Root cause caught during live Buyer E2E testing:
--   When creating a new auth.users account whose email already existed as an orphaned
--   BUYER row in public.users (e.g., auth_uid IS NULL after deleting an earlier auth user),
--   handle_new_auth_user() used `ON CONFLICT (auth_uid)` only, raising:
--     23505: duplicate key value violates unique constraint "users_email_key"
--   which Supabase Auth surfaces as "Database error creating new user".
--
-- Security guarantee:
--   * Never overwrites an already-linked account (auth_uid IS NOT NULL AND <> NEW.id).
--   * Never auto-links an orphaned ADMIN or VENDOR row by email (prevents privilege takeover).
--   * Only re-links orphaned BUYER rows (auth_uid IS NULL AND role = 'BUYER').
--   * Always safely initializes new accounts as role = 'BUYER', partner_status = 'PENDING'.

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_existing_buyer_id UUID;
  v_business_name TEXT;
  v_phone TEXT;
  v_safe_phone TEXT;
  v_area TEXT;
  v_fssai TEXT;
  v_full_name TEXT;
  v_clean_email TEXT;
BEGIN
  v_clean_email := NULLIF(LOWER(TRIM(COALESCE(NEW.email, ''))), '');
  v_full_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
    split_part(COALESCE(NEW.email, 'user'), '@', 1)
  );
  v_phone := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'phone', '')), '');

  -- 1. Already linked by auth_uid (idempotent re-entry)
  SELECT id INTO v_user_id
  FROM public.users
  WHERE auth_uid = NEW.id
  LIMIT 1;

  IF v_user_id IS NULL THEN
    -- 2. Only re-link an orphaned BUYER profile (auth_uid IS NULL, exact email match).
    --    Never auto-link ADMIN/VENDOR rows or hijack an already-linked auth_uid.
    IF v_clean_email IS NOT NULL THEN
      SELECT id INTO v_existing_buyer_id
      FROM public.users
      WHERE LOWER(email) = v_clean_email
        AND auth_uid IS NULL
        AND role = 'BUYER'
      LIMIT 1;
    END IF;

    v_safe_phone := CASE
      WHEN v_phone IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.phone = v_phone)
      THEN v_phone
      ELSE NULL
    END;

    IF v_existing_buyer_id IS NOT NULL THEN
      UPDATE public.users
      SET
        auth_uid = NEW.id,
        full_name = COALESCE(NULLIF(TRIM(public.users.full_name), ''), v_full_name),
        phone = COALESCE(public.users.phone, v_safe_phone)
      WHERE id = v_existing_buyer_id
      RETURNING id INTO v_user_id;
    ELSE
      -- Check email conflict against an existing linked/privileged row so we raise a clear error
      IF v_clean_email IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.users WHERE LOWER(email) = v_clean_email
      ) THEN
        RAISE EXCEPTION 'ACCOUNT_EMAIL_CONFLICT: A public.users profile with email % already exists and cannot be auto-linked.', v_clean_email
          USING ERRCODE = '23505';
      END IF;

      INSERT INTO public.users (auth_uid, email, full_name, phone, role, partner_status, is_suspended)
      VALUES (
        NEW.id,
        COALESCE(v_clean_email, NEW.email),
        v_full_name,
        v_safe_phone,
        'BUYER',
        'PENDING',
        FALSE
      )
      ON CONFLICT (auth_uid) DO UPDATE
      SET email = COALESCE(public.users.email, EXCLUDED.email)
      RETURNING id INTO v_user_id;
    END IF;
  END IF;

  -- 3. Auto-create PENDING partner application if signup metadata includes business_name
  v_business_name := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'business_name', '')), '');
  IF v_business_name IS NOT NULL
     AND v_user_id IS NOT NULL
     AND to_regclass('public.partner_applications') IS NOT NULL
  THEN
    v_area := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'area'), ''), 'Pending Zone');
    v_fssai := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'fssai_number', '')), '');

    INSERT INTO public.partner_applications (
      user_id,
      owner_name,
      business_name,
      phone,
      email,
      location_text,
      fssai_number,
      fssai_status,
      status
    )
    SELECT
      v_user_id,
      v_full_name,
      v_business_name,
      COALESCE(v_phone, 'Not provided'),
      COALESCE(v_clean_email, NEW.email),
      v_area,
      v_fssai,
      'DOC_PENDING',
      'PENDING'
    WHERE NOT EXISTS (
      SELECT 1 FROM public.partner_applications pa
      WHERE pa.user_id = v_user_id
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
