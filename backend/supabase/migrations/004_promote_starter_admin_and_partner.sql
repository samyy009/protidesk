-- ProtiDesk Role Assignment & Starter Account Confirmation (No hardcoded passwords in Git)
-- Run AFTER:
--   1) Creating admin@protidesk.in & partner@protidesk.in in Supabase Auth (or your custom emails)
--   2) Running schema.sql + admin_partner_dashboards.sql + 003_partner_change_requests_and_strong_auth.sql
--
-- If you used custom emails instead of admin@protidesk.in / partner@protidesk.in,
-- edit the two email literals below before clicking Run.

DO $$
DECLARE
  v_admin_email   TEXT := 'admin@protidesk.in';
  v_partner_email TEXT := 'partner@protidesk.in';
  v_admin_au_id   UUID;
  v_partner_au_id UUID;
  v_partner_uid   UUID;
BEGIN
  -- 1. Confirm emails cleanly
  UPDATE auth.users
  SET
    email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
    updated_at = NOW()
  WHERE LOWER(email) IN (LOWER(v_admin_email), LOWER(v_partner_email));

  -- 2. Promote Admin in public.users
  SELECT id INTO v_admin_au_id
  FROM auth.users
  WHERE LOWER(email) = LOWER(v_admin_email)
  LIMIT 1;

  IF v_admin_au_id IS NOT NULL THEN
    UPDATE public.users
    SET
      auth_uid = COALESCE(auth_uid, v_admin_au_id),
      role = 'ADMIN',
      partner_status = 'APPROVED',
      is_suspended = FALSE,
      email = v_admin_email,
      full_name = COALESCE(full_name, 'ProtiDesk Platform Admin')
    WHERE auth_uid = v_admin_au_id OR LOWER(email) = LOWER(v_admin_email);

    IF NOT FOUND THEN
      INSERT INTO public.users (auth_uid, email, full_name, phone, role, partner_status, is_suspended)
      VALUES (
        v_admin_au_id,
        v_admin_email,
        'ProtiDesk Platform Admin',
        CASE WHEN EXISTS (SELECT 1 FROM public.users WHERE phone = '9900000001') THEN NULL ELSE '9900000001' END,
        'ADMIN',
        'APPROVED',
        FALSE
      );
    END IF;
  END IF;

  -- 3. Promote Food Partner in public.users
  SELECT id INTO v_partner_au_id
  FROM auth.users
  WHERE LOWER(email) = LOWER(v_partner_email)
  LIMIT 1;

  IF v_partner_au_id IS NOT NULL THEN
    UPDATE public.users
    SET
      auth_uid = COALESCE(auth_uid, v_partner_au_id),
      role = 'VENDOR',
      partner_status = 'APPROVED',
      is_suspended = FALSE,
      email = v_partner_email,
      full_name = COALESCE(full_name, 'Raju Patel')
    WHERE auth_uid = v_partner_au_id OR LOWER(email) = LOWER(v_partner_email);

    IF NOT FOUND THEN
      INSERT INTO public.users (auth_uid, email, full_name, phone, role, partner_status, is_suspended)
      VALUES (
        v_partner_au_id,
        v_partner_email,
        'Raju Patel',
        CASE WHEN EXISTS (SELECT 1 FROM public.users WHERE phone = '919000000001') THEN NULL ELSE '919000000001' END,
        'VENDOR',
        'APPROVED',
        FALSE
      );
    END IF;
  END IF;

  SELECT id INTO v_partner_uid
  FROM public.users
  WHERE LOWER(email) = LOWER(v_partner_email)
  LIMIT 1;

  -- 4. Link starter stall ('Raju Protein & Sprout Cart') to the Food Partner user
  IF v_partner_uid IS NOT NULL THEN
    UPDATE public.stalls s
    SET
      vendor_id = v_partner_uid,
      approval_status = 'ACTIVE'
    WHERE s.id = '22222222-2222-4222-8222-222222222201'
       OR (s.vendor_id IS NULL AND s.name = 'Raju Protein & Sprout Cart');

    -- 5. Record an APPROVED onboarding application entry if none exists yet
    INSERT INTO public.partner_applications (
      user_id,
      owner_name,
      business_name,
      phone,
      email,
      location_text,
      fssai_number,
      fssai_status,
      status,
      reviewer_notes,
      reviewed_at
    )
    SELECT
      u.id,
      COALESCE(u.full_name, 'Raju Patel'),
      'Raju Protein & Sprout Cart',
      COALESCE(u.phone, '919000000001'),
      u.email,
      'Outside Gold Gym & Tech Park Gate 2',
      '21224001000482',
      'VERIFIED',
      'APPROVED',
      'Starter Food Partner linked & verified',
      NOW()
    FROM public.users u
    WHERE u.id = v_partner_uid
      AND NOT EXISTS (
        SELECT 1 FROM public.partner_applications pa
        WHERE pa.user_id = u.id
      );
  END IF;
END $$;
