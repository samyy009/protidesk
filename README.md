# ProtiDesk — Gym Fuel. Desk Ready.

A **₹0-budget, pure-connector Progressive Web App (PWA)** connecting busy **5-day office commuters** and **6-day gym members** with hygienic, affordable local street-food micro-vendors (₹50–₹80 protein sprout salads/boiled eggs and ₹90–₹180 oats/chia/PB toast pop-up stalls) across Tier 1 & Tier 2 cities.

> Zero dark stores • Zero delivery fleet fees • Zero paid Maps or payment gateway APIs • Direct Vendor UPI

---

## Finalized ₹0 Tech Stack
| Layer | Choice | Version / Plan |
| --- | --- | --- |
| **Runtime** | Node.js | `>= 22.0.0` |
| **Frontend & Build** | React + Vite | `react ^18.3.1`, `vite ^6.0.3` |
| **Styling & Icons** | Tailwind CSS + Lucide | `tailwindcss ^3.4.16`, `lucide-react ^0.460.0` |
| **Routing** | React Router | `react-router-dom ^7.18.8` |
| **Maps & Geofencing** | Leaflet + OpenStreetMap (CSS bundled offline) | `leaflet ^1.9.4` (₹0, no API key) |
| **Directions** | Google Maps URL deep-link | Free (`https://www.google.com/maps/dir/...`) |
| **Weather / Rain Alerts** | Open-Meteo API | Free (no API key or card) |
| **QR Codes & Direct UPI** | `qrcode.react` + `upi://pay` deep-links | `^4.2.0` (₹0 gateway fees) |
| **Backend, DB & Auth** | Supabase (PostgreSQL + PostGIS + Realtime + Auth) | `@supabase/supabase-js ^2.120.1` (Free Tier) + `localStorage` offline fallback |
| **Audio Alerts** | Browser Web Audio API | Built-in (no external MP3s) |
| **PWA & Offline Sync** | Web Manifest + Service Worker (`public/sw.js`) + Queue | Built-in |
| **Hosting** | Vercel (primary) / Netlify (`_redirects`) | Free Tier |
| **Multi-Language** | Custom lightweight i18n (`src/i18n/translations.js`) | English, हिन्दी, ಕನ್ನಡ |

> See [CONTRIBUTING.md](CONTRIBUTING.md) for the team workflow (`@samyy009` & `@NandeeshMN`).

---

## Routes & Core Roles
| Route | Role | Local Demo PIN | Highlights |
| --- | --- | --- | --- |
| `/` | **Buyer App** | Open | Routine Modes, 5-Day/6-Day Passes with +1 Rain Rollover, Smart Swap, 1-Tap Bowl Customizer, My Usual reorder, Direct UPI Pay sheet (`upi://pay`), Slot Capacity Caps, OSM Map |
| `/stall/:id` | **Direct Stall QR Page** | Open | Dedicated page opened when commuters scan a stall's countertop QR standee |
| `/partner` | **ProtiDesk Partner** | `1234` | Large one-hand buttons, Batch-Prep Summary, 2-Min Menu Templates, Stock Counter + Walk-In Buffer, Offline Sync Queue, Live GPS Pin, Rain Mode, 25% Clear-Out, Emergency Close, Seasonal Analytics, Printable QR Standee |
| `/admin` | **Admin Panel** | `9999` | Stall Approval & Verified Clean Hygiene Checklist, 500m Geofence Map Manager, Waste Reduction Metrics, Dead-Man's Switch (>30m missed check-in monitor), QR Standee generator |

---

## Local Development
```bash
cd frontend
npm install
npm run dev
```

To verify builds and automated backend checks:
```bash
cd frontend
npm run build
node ../scripts/verify-schema.mjs
node ../scripts/test-backend.mjs
```

---

## Free Supabase Setup (Live Multi-Phone PostgreSQL + PostGIS Sync)
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New Query**, paste the full contents of [`backend/supabase/schema.sql`](backend/supabase/schema.sql), and click **Run**.
   - Enables `postgis` and `pgcrypto`
   - Creates `users`, `zones`, `stalls`, `menu_items`, `routine_passes`, `orders`, and `daily_inventory_logs` with FK/RLS indexes and server anti-tampering triggers (`guard_user_role`, `guard_stall_approval`)
   - Adds RPC functions: `get_nearby_stalls`, `handle_rain_rollover` (once-daily IST guard), `place_express_order`, `cancel_order_and_restore_stock`, and `buyer_ping`
   - Enables Row Level Security (RLS) policies and Realtime publication on `stalls`, `menu_items`, `orders`, `routine_passes`, and `zones`
   - *(Upgrading an already-seeded DB? Run [`backend/supabase/migrations/002_indexes_and_atomic_orders.sql`](backend/supabase/migrations/002_indexes_and_atomic_orders.sql) and [`backend/supabase/migrations/admin_partner_dashboards.sql`](backend/supabase/migrations/admin_partner_dashboards.sql)!)*
3. *(Recommended — Full Admin, Partner Change Approval & Security Hardening)* Run in this exact order in **Supabase SQL Editor**:
   - [`backend/supabase/migrations/admin_partner_dashboards.sql`](backend/supabase/migrations/admin_partner_dashboards.sql)
   - [`backend/supabase/migrations/003_partner_change_requests_and_strong_auth.sql`](backend/supabase/migrations/003_partner_change_requests_and_strong_auth.sql)
   - Run `node scripts/provision-auth-accounts.mjs` locally (writes strong >=18-char passwords to gitignored `.credentials.local`), OR create your Admin & Partner users manually in Supabase Dashboard → **Authentication → Users**
   - [`backend/supabase/migrations/004_promote_starter_admin_and_partner.sql`](backend/supabase/migrations/004_promote_starter_admin_and_partner.sql)
   - [`backend/supabase/migrations/005_security_guards_and_rls_hardening.sql`](backend/supabase/migrations/005_security_guards_and_rls_hardening.sql) (order transition/column guards, `clear_out_active` lock, RPC bounds validation, cached InitPlan RLS, email-confirmed partner signup trigger)
   - [`backend/supabase/migrations/006_instant_safe_ops_rpc.sql`](backend/supabase/migrations/006_instant_safe_ops_rpc.sql) (instant safe daily ops for approved partners: Clear-Out deals 15%–30% off & morning GPS check-ins ≤150m; larger moves/discounts stay Admin-approved)
   - [`backend/supabase/migrations/automations.sql`](backend/supabase/migrations/automations.sql) (for `v_next_day_prep_forecast` and Dead-Man's Switch SQL helpers)
4. *(Optional)* Run [`backend/supabase/seed.sql`](backend/supabase/seed.sql) to preload 3 sample stalls and 1 zone into PostgreSQL for multi-phone testing.
5. *(Only for open multi-phone pilot testing without Auth login)* Run [`backend/supabase/dev_demo_rls.sql`](backend/supabase/dev_demo_rls.sql), and re-run `schema.sql` before public production launch.
6. Copy `frontend/.env.example` to `frontend/.env` and fill in your Supabase keys:
   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-key
   ```
7. Restart `npm run dev`. The top badge switches from `LOCAL` to `LIVE` automatically when connected.

*(If `.env` is left empty, the entire app stays 100% functional using `localStorage` fallback!)*

### Automated Keep-Alive & GitHub Actions (₹0)
- **Supabase Keep-Alive (`supabase-keepalive.yml`):** Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in GitHub → **Settings → Secrets and variables → Actions** to ping your DB every 3 days (prevents 7-day free-tier auto-pause) + daily morning check. *(Note: `REQUIRE_SUPABASE_SECRETS` defaults to `'false'` until you add those secrets; flip it to `'true'` once configured so missing secrets fail loudly instead of passing silently.)* Run locally anytime via `npm run db:health`.
- **Automated PR Rules (`pr-automation.yml`):** Validates `### Changes Made` & `### Testing`, auto-assigns reviewer (`@samyy009` ↔ `@NandeeshMN`), and auto-labels PRs (`frontend` / `backend` / `automation`).
- **1-Command Ship (`npm run ship`):** Runs `git status` → stash/pull `main` → `feature/<task>` → `verify-schema.mjs` + `test-backend.mjs` + `npm run build` → commit → push → opens pre-filled PR.

---

## Free Production Deployment (Vercel / Netlify)
### Option A: Vercel (Free Tier)
1. Push this repo to `https://github.com/samyy009/protidesk`.
2. Import the repo at [vercel.com/new](https://vercel.com/new) and set **Root Directory** to `frontend`.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Environment Variables (optional for demo mode).
4. Click **Deploy**. `frontend/vercel.json` handles SPA routing so `/partner`, `/admin`, and `/stall/:id` never 404 on refresh.

### Option B: Netlify (Free Tier)
1. Import `samyy009/protidesk` at [app.netlify.com](https://app.netlify.com).
2. Base directory: `frontend` • Build command: `npm run build` • Publish directory: `frontend/dist`.
3. `frontend/public/_redirects` automatically handles SPA route refreshes.

---

## Push to GitHub (`https://github.com/samyy009/protidesk`)
```bash
git init
git add .
git commit -m "ProtiDesk MVP: Buyer, Partner, Admin, Routing, Supabase PostGIS, i18n, Offline Sync & QR Standees"
git branch -M main
git remote add origin https://github.com/samyy009/protidesk.git
git push -u origin main
```

---

## Contributing & Help Wanted (Open Source)
External contributors are welcome! You do **not** need `.env` keys or a Supabase account to contribute — ProtiDesk runs locally in `LOCAL` mode (`cd frontend && npm install && npm run dev`).
1. Read [CONTRIBUTING.md](CONTRIBUTING.md) (**Fork → `feature/<task>` → Pull Request to `main`**, keeping the stack 100% free ₹0).
2. Browse open discussions or pick an item from [Issue #2 (Help Wanted & Ideas)](https://github.com/samyy009/protidesk/issues/2).

---

## Pilot Launch Checklist (First 5 Stalls)
- [ ] Pick **1 dense office campus + 2–3 nearby gyms** (single 500m radius zone).
- [ ] Onboard **5 stalls** (mix of ₹50–₹80 sprout/egg carts and ₹90–₹180 oats/PB toast pop-ups).
- [ ] Complete **Weekly Hygiene Check** (gloves, covered prep, clean packaging, ₹100/yr basic FSSAI registration).
- [ ] Configure each vendor's **Walk-In Cash Buffer** and **Direct UPI ID** (`upi://pay`).
- [ ] Print & place each stall's **A5 QR Standee** from Partner/Admin Panel (*"Skip the Line — ₹0 Delivery Fee!"*).
- [ ] Run a 2-day dry run testing **Rain Mode (+1 pass rollover)**, **25% Clear-Out**, **Live GPS Pin relocation**, and **2 Mins Away audio chime**.
- [ ] Share the live URL in local gym noticeboards and office WhatsApp/Slack groups — track daily repeat rate, pickup wait time (<30s), and unsold food reduction (%).
