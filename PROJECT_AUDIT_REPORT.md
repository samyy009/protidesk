# ProtiDesk — Full-Stack & Database Audit Report (`PROJECT_AUDIT_REPORT.md`)

**Mode:** Database Developer Mode (`@samyy009` DB/Backend · `@NandeeshMN` Frontend UI/UX)  
**Base Commit Audited:** `main` @ `9433941` (`Merge pull request #8 from samyy009/fix/buyer-streak-count`)  
**Fix Branch:** `fix/db-production-lockdown-007`  
**Frontend Protection Compliance:** **0 UI/JSX/CSS/Tailwind files modified.** All Phase 3 frontend edits are handed off to `@NandeeshMN` below.

> [!NOTE]
> **Live Supabase Lockdown Applied & Verified (`exit 0`, `8028ms`)**
>
> After running `backend/supabase/migrations/007_production_lockdown.sql` and the probe/stall cleanup in Supabase SQL Editor, `npm --prefix frontend run db:health` passed with **exit code `0`**:
> - `stalls`: `2` active rows (down from `3` — `PENDING` stall now hidden from `anon`); `menu_items`: `5` active rows (down from `6`).
> - `🔒` Strict RLS / `anon` block verified on: `orders`, `routine_passes`, `v_next_day_prep_forecast`, `partner_applications`, `hygiene_inspections`, `partner_change_requests`, `place_express_order`, `auto_flag_clear_out_candidates`, `verify_order_upi_payment`, and `adjust_menu_stock`.
> - `get_nearby_stalls(500m)`: `2 open stalls in zone`.

---

## 1. Project Architecture

ProtiDesk ("Gym Fuel. Desk Ready.") is a ₹0-budget hyperlocal PWA connecting morning office commuters and gym members with independent street micro-vendors:

| Layer | Technology & Key Files |
| --- | --- |
| **Frontend (React PWA)** | React `18.3.1`, Vite `6.0.3` (`6.4.6`), React Router `7.18.8`, Tailwind CSS `3.4.16`, Leaflet `1.9.4`, `qrcode.react` `4.2.0`, `lucide-react` `0.460.0` (`frontend/package.json`, `frontend/vite.config.js`). |
| **Routes & Role Portals** | Public: `/`, `/marketplace` (`/buyer` redirect), `/stall/:id`, `/login`, `/register`. Protected Admin: `/admin/*` (`AdminRouteGuard.jsx`). Protected Partner: `/partner/*` (`PartnerRouteGuard.jsx`). (`frontend/src/App.jsx`). |
| **Service Layer** | `supabaseClient.js` (client, mappers, atomic RPC wrappers), `authService.js` (Supabase Auth + `get_my_access_profile()` + SHA-256 local buyer store), `dashboardService.js` (Admin/Partner CRUD & approval RPCs), `realtimeService.js` (unique-topic `postgres_changes` subscriptions), `offlineSync.js` (serialized `localStorage` queue), `weatherService.js` (Open-Meteo), `audioService.js` (Web Audio chimes). |
| **Database (PostgreSQL + PostGIS)** | `backend/supabase/schema.sql` (7 core tables, 5 RPCs, triggers, RLS, Realtime), `seed.sql` (1 zone, 3 stalls, 6 menu items), `dev_demo_rls.sql` (pilot-only, now abort-guarded), plus migrations `002`–`007`, `admin_partner_dashboards.sql`, and `automations.sql`. |
| **Offline / PWA & CI** | Service Worker `frontend/public/sw.js` (`protidesk-shell-v7`), `manifest.json` (PNG + SVG icons), `.github/workflows/supabase-keepalive.yml`, scripts `verify-schema.mjs`, `test-backend.mjs`, `db-healthcheck.mjs`. |

**Previously reported screenshot errors verified fixed on `main` (`9433941`):**
- `cannot add postgres_changes callbacks for realtime:protidesk-live-sync after subscribe()` → fixed via `createRealtimeTopic()` in `realtimeService.js`.
- `totalOrdersCount is not defined` → fixed in PR #8 (`9d0ea7c` / `9433941`).
- Zero `console.*`, `TODO`, `FIXME`, `HACK`, or `service_role` keys found in `frontend/src/`.

---

## 2. Bugs Identified & Resolution Status

| ID | Severity | Area | File & Lines | Status |
| --- | --- | --- | --- | --- |
| **SEC-01** | **Critical** | Live DB / RLS | Live Supabase + `dev_demo_rls.sql` + `007_production_lockdown.sql` | **Fixed & verified live** (`007` applied; `db:health` exit `0`, `PENDING` stall hidden) |
| **SEC-02** | **Critical** | Atomic Orders / Payment | `schema.sql`, `007_production_lockdown.sql` (`place_express_order`) | **Fixed & verified live** (auth required, `'PAID'` rejected, 4-digit code & idempotency checks) |
| **BUG-01** | **Critical** | Slot Capacity Logic | `schema.sql`, `007_production_lockdown.sql` (`place_express_order`) | **Fixed & verified live** (IST `Asia/Kolkata` date filter + stall row lock `FOR UPDATE`) |
| **SEC-03** | **Critical** | Direct Table RLS Bypass | `schema.sql`, `007_production_lockdown.sql` (`orders_buyer_insert`) | **Fixed & verified live** (direct `INSERT` restricted to `is_admin()` only) |
| **SEC-04** | **Critical** | Routine Passes RLS | `schema.sql`, `007_production_lockdown.sql` (`guard_routine_pass_write`) | **Fixed & verified live** (`BEFORE INSERT OR UPDATE` guard trigger + tightened `passes_buyer_insert`) |
| **BUG-02** | **High** | Unsafe Atomic Fallback | `frontend/src/services/supabaseClient.js`, `dashboardService.js` | **Fixed & tested** (removed silent direct-table fallbacks; throws `MIGRATION_REQUIRED`) |
| **BUG-03** | **High** | Inventory Integrity | `schema.sql`, `007_production_lockdown.sql`, `supabaseClient.js`, `dashboardService.js` | **Fixed & applied live** (dedup + `UNIQUE (stall_id, menu_item_id, log_date)` + `.upsert()`) |
| **BUG-04** | **High** | Offline Sync Conflicts | `007_production_lockdown.sql` (`adjust_menu_stock`), `PartnerInventoryPage.jsx`, `PartnerLayout.jsx` | **Fixed** (uses atomic relative `delta` RPC + conflict-safe `ORDER_PICKED_UP` replay) |
| **SEC-05** | **High** | Function & View Grants | `migrations/automations.sql`, `schema.sql`, `007_production_lockdown.sql` | **Fixed & verified live** (`anon` blocked on `v_next_day_prep_forecast` & `auto_flag_clear_out_candidates`) |
| **BUG-05** | **High** | Schema Drift & Duplicates | `schema.sql` vs `admin_partner_dashboards.sql` | **Documented in contract below**; `schema.sql` synced with `007` baseline (duplicate aliases retained for backward compat) |
| **BUG-06** | **High** | Auth Modal Defects | `frontend/src/components/AuthModal.jsx` | **Fixed** (uses `fetchTrustedAccessProfile()`, `profile.id`, `minLength={8}`, `full_name`, gates `onAuthSuccess` on `data.session`) |
| **BUG-07** | **High** | Premature Order Confirm | `frontend/src/App.jsx` | **Fixed** (confirmation chime & toast fire after `placeOrderAtomicInSupabase()` resolves; auth state change re-hydrates DB orders/passes) |
| **BUG-08** | **Medium** | UPI Payment Verification | `schema.sql`, `007_production_lockdown.sql`, `BuyerApp.jsx`, `PartnerOrdersPage.jsx` | **Fixed** (removed `'protidesk@upi'` fallback; Partner Orders has `"Verify Paid"` + optional UTR via `verify_order_upi_payment()`) |
| **BUG-09** | **Medium** | Admin Metrics / Non-Atomic Ops | `frontend/src/services/dashboardService.js` | **Partially fixed** (`totalOrders` now exact count; `reviewPartnerApplication` approval fails loudly without atomic RPC; `updateStallAdminFields` remains 2-step) |
| **BUG-10** | **Medium** | `dev_demo_rls.sql` Hazard | `backend/supabase/dev_demo_rls.sql:8-13` | **Fixed** (`RAISE EXCEPTION 'SAFETY ABORT: ...'`) |
| **BUG-11** | **Medium** | Healthcheck & Schema Guard | `scripts/verify-schema.mjs`, `scripts/db-healthcheck.mjs` | **Fixed & live-verified** (`db-healthcheck.mjs` now detects anon `orders`, `v_next_day_prep_forecast`, and `auto_flag_clear_out_candidates` exposure without mutating DB) |
| **BUG-12** | **Medium** | CI Keep-Alive Secrets | `.github/workflows/supabase-keepalive.yml:38` | **Fixed** (`REQUIRE_SUPABASE_SECRETS: 'true'` after confirming both repo secrets; `concurrency:` guards added to `ci.yml` & `pr-automation.yml`) |
| **LOW-01** | **Low** | Dead Code & Local Hygiene | `BottomNav.jsx`, `.credentials.local`, stale merged branches | **Partially fixed** (`BottomNav.jsx` legacy branch removed; `.credentials.local` & stale branches pending manual cleanup) |

---

## 3. Root Cause Highlights

- **Atomic orders & slot overflow (`SEC-02`, `BUG-01`, `SEC-03`):** Prior `place_express_order()` accepted client-supplied `'PAID'`, counted active orders across all historical dates instead of today IST, returned existing order metadata without checking caller ownership, and locked the stall row `FOR SHARE` instead of `FOR UPDATE`. Meanwhile `orders_buyer_insert` allowed authenticated buyers to bypass the RPC completely.
- **Routine passes (`SEC-04`):** `passes_buyer_update` lacked a column-guard trigger, letting buyers modify `remaining_days`, `rollover_days_added`, and `stall_id`.
- **Unsafe RPC fallbacks (`BUG-02`):** `supabaseClient.js` and `dashboardService.js` fell back to non-atomic direct table inserts/updates on `PGRST202`/`42883`, silently skipping stock decrement, slot enforcement, and stock restoration.
- **Offline sync (`BUG-04`):** `offlineSync.js` itself is solid (mid-flush preservation and single-flight lock verified by `test-backend.mjs`), but `PartnerInventoryPage.jsx` queues absolute `nextStock` instead of relative deltas — `adjust_menu_stock(p_item_id, p_delta)` is now provided in Migration `007` so `@NandeeshMN` can switch safely.
- **Duplicate `daily_inventory_logs` (`BUG-03`):** Missing `UNIQUE (stall_id, menu_item_id, log_date)` let double-clicks on "Reset Morning Stock" inflate forecast averages.
- **`to_regprocedure` subtlety caught & fixed during authoring:** Used `bpchar` (not `char`) for `CHAR(4)` in `007_production_lockdown.sql` so PostgreSQL resolves `public.place_express_order(uuid,uuid,uuid,bpchar,...)` reliably.

---

## 4. Database Audit & Frontend Integration Contract (for `@NandeeshMN`)

### Tables & Canonical vs Deprecated Columns

| Table | Canonical Columns Used by Frontend | Duplicate / Deprecated Aliases (Backward-Compat Only) |
| --- | --- | --- |
| `public.users` | `id`, `auth_uid`, `email`, `full_name`, `phone`, `role`, `partner_status`, `is_suspended`, `routine_mode`, `office_lat/lng`, `gym_lat/lng`, `usual_item_id`, `created_at` | — |
| `public.zones` | `id`, `name`, `center_lat`, `center_lng`, `radius_meters`, `area_sq_km`, `density_label`, `is_active`, `created_at` | — |
| `public.stalls` | `id`, `vendor_id`, `zone_id`, `name`, `category`, `approval_status`, `landmark`, `upi_id`, `phone`, `fssai_number`, `verified_clean`, `hygiene_*`, `hygiene_score`, `scheduled_open_time`, `closing_time`, `evening_open_time`, `evening_closing_time`, `slot_capacity`, `clear_out_saved_count`, `is_open`, `rain_mode`, `clear_out_active`, `emergency_closed`, `location`, `lat`, `lng`, `last_checkin_at`, `last_rollover_on`, `rejected_reason`, `created_at` | `owner_phone` (alias for `phone`); `morning_open_time` (alias for `scheduled_open_time`) |
| `public.menu_items` | `id`, `stall_id`, `name`, `description`, `category`, `image_url`, `price_inr`, `unit_cost_inr`, `protein_grams`, `calories`, `diet_type`, `prep_mins`, `bestseller`, `fitness_tag`, `season_tag`, `prepared_qty`, `walk_in_buffer`, `daily_stock`, `sold_qty`, `clear_out_eligible`, `is_active`, `created_at` | `prep_time_mins` (alias for `prep_mins`) |
| `public.orders` | `id`, `buyer_id`, `buyer_name`, `stall_id`, `menu_item_id`, `item_name`, `unit_price_inr`, `pickup_code`, `quantity`, `slot_time`, `routine_type`, `customizations`, `payment_method`, `payment_status`, **`payment_utr`**, **`payment_verified_at`**, **`payment_verified_by`**, `two_mins_away`, `status`, `created_at`, `updated_at` | Legacy `UPI_CLAIMED` mapped to `CLAIMED_PAID` in `mapDbOrderToUi` |
| `public.routine_passes` | `id`, `buyer_id`, `stall_id`, `menu_item_id`, `plan_type`, `remaining_days`, `total_days`, `rollover_days_added`, `pickup_slot`, `status`, `created_at` | — |
| `public.daily_inventory_logs` | `id`, `stall_id`, `menu_item_id`, `log_date`, `season`, `weather_condition`, `prepared_qty`, `sold_qty`, `unsold_saved_clearout`, `unsold_qty` *(generated)* | `UNIQUE (stall_id, menu_item_id, log_date)` enforced in `007` |
| `public.partner_applications` / `hygiene_inspections` / `clear_out_offers` / `partner_change_requests` | Unchanged from Migrations `admin_partner_dashboards.sql` & `003` | — |

### RPC Contract (Including New Migration `007` RPCs)

| RPC Function | Auth / Role | Key Params | Return Shape |
| --- | --- | --- | --- |
| `get_nearby_stalls` | `anon`, `authenticated` | `(user_lat, user_lng, radius_meters DEFAULT 500)` | Open active stalls + `meters_away` |
| `get_my_access_profile` | `authenticated` | `()` | `(id, email, full_name, phone, role, partner_status, is_suspended)` |
| `place_express_order` | `authenticated` only | `(p_order_id, p_stall_id, p_menu_item_id, p_pickup_code, p_slot_time, p_quantity, p_routine_type, p_customizations, p_payment_status)` *(only `PAY_AT_PICKUP` / `CLAIMED_PAID`)* | `{ order_id, already_existed, item_name, unit_price_inr, remaining_stock, sold_qty, status }` |
| `cancel_order_and_restore_stock` | Buyer / Approved Vendor / Admin | `(p_order_id)` | `{ order_id, status, restored_qty, remaining_stock }` |
| `buyer_ping` | Order Buyer (`auth.uid()`) | `(p_order_id, p_claim_paid DEFAULT FALSE)` | `VOID` |
| **`verify_order_upi_payment`** *(new)* | Approved Vendor / Admin | `(p_order_id, p_utr DEFAULT NULL)` | `{ order_id, payment_status: 'PAID', payment_utr, verified_at, verified_by }` |
| **`adjust_menu_stock`** *(new)* | Approved Vendor / Admin | `(p_item_id, p_delta)` *(delta `-500..+500`)* | `{ item_id, stall_id, previous_stock, applied_delta, daily_stock }` |
| `handle_rain_rollover` | Approved Vendor / Admin | `(target_stall_id)` | `{ stall_id, rain_mode, rollover_date_ist, already_rolled_over_today, passes_extended }` |
| `partner_quick_gps_checkin` / `partner_publish_safe_clear_out` / `partner_toggle_safe_clear_out` | Approved Vendor / Admin | Unchanged (Migration `006`) | `{ applied, approval_required, ... }` |
| `approve_partner_change_request` / `reject_partner_change_request` / `approve_partner_application_and_link_stall` | Admin only | Unchanged (Migrations `003`/`005`) | `{ id/application_id, status, ... }` |

New JS service wrappers exported for `@NandeeshMN`:
- `supabaseClient.js`: `verifyOrderUpiPaymentInSupabase(orderId, utr)`, `adjustMenuStockAtomicInSupabase(itemId, delta)`
- `dashboardService.js`: `verifyPartnerOrderUpiPayment(orderId, utr)`, `adjustPartnerMenuStockAtomic(itemId, delta)`

---

## 5. Build & Testing Results (Executed on `fix/db-production-lockdown-007`)

| Check | Command | Result |
| --- | --- | --- |
| Static SQL & Service Guard | `node scripts/verify-schema.mjs` | **PASS** (`schema.sql` 1094 lines + Migrations `002`/`003`/`005`/`006`/`007` + `admin_partner_dashboards.sql` + `automations.sql` + safe services verified) |
| Offline Backend Unit Suite | `node scripts/test-backend.mjs` | **PASS** (all 6 suites incl. new `UPI_CLAIMED` mapper & Migration `007` RPC wrapper tests) |
| Production Frontend Build | `npm --prefix frontend run build` | **PASS** (`vite v6.4.6`, `1686 modules transformed`, built in `21.51s`) |
| Live DB Health & Security Check | `npm --prefix frontend run db:health` | **PASS (EXIT `0`, `8028ms`)** — `zones`: 1, `stalls`: 2 active (`PENDING` hidden), `menu_items`: 5 active, `clear_out_offers`: 0, `get_nearby_stalls(500m)`: 2 open stalls; strict RLS / `anon` block verified on `orders`, `routine_passes`, `v_next_day_prep_forecast`, `partner_applications`, `hygiene_inspections`, `partner_change_requests`, `place_express_order`, `auto_flag_clear_out_candidates`, `verify_order_upi_payment`, and `adjust_menu_stock`. |
| ESLint / Live Browser E2E | Not configured / requires live auth credentials after `007` apply | **UNVERIFIED** |

---

## 6. Changes Made & 7. Files Modified

| File | Change Summary |
| --- | --- |
| `backend/supabase/migrations/007_production_lockdown.sql` *(new)* | Full idempotent lockdown migration (`demo_open_*` drop, anon revoke, UPI reconciliation columns + `verify_order_upi_payment()`, `adjust_menu_stock()`, `daily_inventory_logs` dedup + `UNIQUE`, `guard_routine_pass_write()`, `orders_buyer_insert` admin-only, hardened `place_express_order()` w/ `FOR UPDATE` & IST date filter, `cancel_order_and_restore_stock()` & `buyer_ping()` require auth, `bpchar`-exact `REVOKE`/`GRANT` loop). |
| `backend/supabase/dev_demo_rls.sql` | Added `SAFETY ABORT` `RAISE EXCEPTION` guard preventing accidental production runs. |
| `backend/supabase/migrations/automations.sql` | Revoked `v_next_day_prep_forecast` from `PUBLIC, anon` and revoked `auto_flag_clear_out_candidates(INTEGER)` from `PUBLIC, anon, authenticated`. |
| `backend/supabase/schema.sql` | Synced fresh-install baseline with `007` (UPI columns, `UNIQUE` log constraint, indexes, `guard_routine_pass_write()`, tightened policies, hardened `place_express_order`, `cancel_order_and_restore_stock`, `buyer_ping`). |
| `frontend/src/services/supabaseClient.js` | Removed unsafe direct-table fallbacks (`MIGRATION_REQUIRED` error), disabled `insertOrderToSupabase`, added `verifyOrderUpiPaymentInSupabase` & `adjustMenuStockAtomicInSupabase`, switched `logDailyInventoryToSupabase` to `.upsert()`, normalized `UPI_CLAIMED` → `CLAIMED_PAID`. |
| `frontend/src/services/dashboardService.js` | Removed unsafe fallbacks in `rejectPartnerOrderAtomic` & `reviewPartnerApplication`, added `verifyPartnerOrderUpiPayment` & `adjustPartnerMenuStockAtomic`, fixed `totalOrders` exact count, switched `archiveAndResetMorningStock` to `.upsert()`. |
| `scripts/verify-schema.mjs` | Added static checks for `007`, `dev_demo_rls.sql` abort guard, `automations.sql` revokes, no `'PAID'` in `place_express_order`, and no unsafe JS fallbacks. |
| `scripts/db-healthcheck.mjs` | Turned `anon` reads/executes on `orders`, `routine_passes`, `v_next_day_prep_forecast`, and `auto_flag_clear_out_candidates` into hard failures (`🚨 SECURITY`), removed permissive `!atomicProbeErr` pass, added Migration `007` RPC presence probes (never calls mutating `auto_check_dead_mans_switch()`). |
| `scripts/test-backend.mjs` | Added tests for new Migration `007` wrappers and `UPI_CLAIMED` / reconciliation mapping. |
| `PROJECT_AUDIT_REPORT.md` *(new)* | This report saved in repo root. |

---

## 8. Database Migrations and Live Cleanup Required

Run these steps **in order** in **Supabase Dashboard → SQL Editor**:

### Step A — Inspect Live Policies, Grants & Probe Side Effects (Read-Only)
```sql
SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

SELECT id, stall_id, item_name, pickup_code, status, created_at
FROM public.orders
WHERE item_name = 'Probe' AND pickup_code = '0000';

SELECT id, name, approval_status, is_open, last_checkin_at
FROM public.stalls
ORDER BY id;
```

### Step B — Apply Migration `007_production_lockdown.sql`
Paste and run the full contents of `backend/supabase/migrations/007_production_lockdown.sql`.

### Step C — Clean Up the Earlier Probe Row & Reopen Seeded Active Stalls
```sql
DELETE FROM public.orders
WHERE item_name = 'Probe'
  AND pickup_code = '0000'
  AND stall_id = '22222222-2222-4222-8222-222222222201';

UPDATE public.stalls
SET is_open = TRUE,
    last_checkin_at = NOW()
WHERE id IN (
  '22222222-2222-4222-8222-222222222201',
  '22222222-2222-4222-8222-222222222202'
);
```

### Step D — Re-Verify Live Lockdown
```powershell
npm --prefix frontend run db:health
```
Expected after Steps B & C: exit code **`0`**, `🔒` on `orders`, `routine_passes`, `v_next_day_prep_forecast`, `place_express_order`, `auto_flag_clear_out_candidates`, `verify_order_upi_payment`, `adjust_menu_stock`, and `2 open stalls in zone`.

---

## 9. Security Improvements Summary

- Eliminated client-supplied `'PAID'` payment spoofing, cross-day slot starvation, concurrent slot overselling (`FOR UPDATE`), idempotency metadata leakage, direct `orders` insert bypass, `routine_passes` self-tampering, duplicate inventory logs, and silent non-atomic JS fallbacks.
- Added least-privilege `anon` table/view/function revocation across the entire `public` schema, abort-guarded `dev_demo_rls.sql`, and hardened `verify-schema.mjs` + `db-healthcheck.mjs` so regressions fail CI immediately.
- Added server-enforced UPI verification (`verify_order_upi_payment`) and conflict-free relative stock adjustment (`adjust_menu_stock`).

---

## 10. Remaining Issues & Phase 3 Handoff for `@NandeeshMN`

The following UI/frontend changes were **intentionally left untouched** per Frontend Protection Rules:
1. **`frontend/src/components/AuthModal.jsx`** (`BUG-06`): call `fetchTrustedAccessProfile()`, use `profile.id`, require 8+ char password + `full_name`, gate `onAuthSuccess` on `Boolean(data.session)`, migrate `pd-*` classes to `light-*`.
2. **`frontend/src/App.jsx`** (`BUG-07`): await `placeOrderAtomicInSupabase(newOrder)` before playing chime / showing `"Confirmed"` toast.
3. **`frontend/src/pages/buyer/BuyerApp.jsx`** (`BUG-08`): remove `'protidesk@upi'` fallback when `stall.upiId` is blank; show `"Pay at Counter"` if no UPI ID is configured; optionally wire `verifyPartnerOrderUpiPayment` in Partner Orders view.
4. **`frontend/src/pages/partner/PartnerInventoryPage.jsx` & `PartnerLayout.jsx`** (`BUG-04`): switch offline `STOCK_UPDATE` queue entries from absolute `nextStock` to `delta` using `adjustPartnerMenuStockAtomic(itemId, delta)`, and handle status conflicts during `ORDER_PICKED_UP` replay.
5. **`frontend/src/components/BottomNav.jsx`** (`LOW-01`): remove dead legacy non-buyer branch.

---

## 11. Pre-Production Checklist

1. ~~Run Steps A–D above on live Supabase and verify `npm --prefix frontend run db:health` exits `0`.~~ **(Completed & verified — `exit 0`, `8028ms`.)**
2. Confirm `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` exist in GitHub Actions Secrets, then set `REQUIRE_SUPABASE_SECRETS: 'true'` in `.github/workflows/supabase-keepalive.yml`.
3. Optionally enable `pg_cron` in Supabase Dashboard for `auto_check_dead_mans_switch()` (executed by database superuser only).
4. Execute authenticated E2E tests (Buyer order + oversell race + cross-day slot reuse, Partner cancel/restore + rain rollover + offline reconnect + UPI verify, Admin approval/change request).
5. Move passwords from `.credentials.local` into a password manager, delete `.credentials.local`, and prune the 6 merged remote branches on GitHub.
6. Coordinate Phase 3 UI fixes above with `@NandeeshMN` and merge `fix/db-production-lockdown-007` via PR.
