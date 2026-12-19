# ProtiDesk — Gym Fuel. Desk Ready.

A **₹0-budget, pure-connector Progressive Web App (PWA)** connecting busy **5-day office commuters** and **6-day gym members** with hygienic, affordable local street-food micro-vendors (₹50–₹80 protein sprout salads/boiled eggs and ₹90–₹180 oats/chia/PB toast pop-up stalls) across Tier 1 & Tier 2 cities.

> Zero dark stores • Zero delivery fleet fees • Zero paid Maps or payment gateway APIs • Direct Vendor UPI

---

## ₹0 Tech Stack
- **Frontend & Routing:** React 18 + Vite + Tailwind CSS + `react-router-dom`
- **Maps & Geofencing:** OpenStreetMap + Leaflet (100% free) + Google Maps directions deep-links
- **Weather / Rain Alerts:** Open-Meteo API (no API key or credit card required)
- **Backend, PostGIS & Realtime:** Supabase Free Tier (PostgreSQL + PostGIS + Realtime + Auth) with automatic `localStorage` offline/demo fallback
- **QR Standees & Direct UPI QR:** `qrcode.react` + print-ready A5 `@media print` CSS
- **Audio Alerts:** Browser Web Audio API (no external MP3s)
- **Multi-Language:** English, हिन्दी (Hindi), and ಕನ್ನಡ (Kannada)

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
npm install
npm run dev
```

To test the production build:
```bash
npm run build
npm run preview
```

---

## Free Supabase Setup (Live Multi-Phone Sync)
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New Query**, paste the full contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
   - Enables `postgis` and `pgcrypto`
   - Creates `users`, `zones`, `stalls`, `menu_items`, `routine_passes`, `orders`, and `daily_inventory_logs`
   - Adds RPC functions: `get_nearby_stalls(user_lat, user_lng, radius_meters)` and `handle_rain_rollover(target_stall_id)`
   - Enables Row Level Security (RLS) policies and Realtime publication on `stalls`, `menu_items`, and `orders`
3. Copy `.env.example` to `.env` and fill in your Supabase keys:
   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-key
   ```
4. Restart `npm run dev`. The top badge switches from `LOCAL` to `LIVE` automatically when connected.

*(If `.env` is left empty, the entire app stays 100% functional using `localStorage` fallback!)*

---

## Free Production Deployment (Vercel / Netlify)
### Option A: Vercel (Free Tier)
1. Push this repo to `https://github.com/samyy009/protidesk`.
2. Import the repo at [vercel.com/new](https://vercel.com/new).
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Environment Variables (optional for demo mode).
4. Click **Deploy**. `vercel.json` handles SPA routing so `/partner`, `/admin`, and `/stall/:id` never 404 on refresh.

### Option B: Netlify (Free Tier)
1. Import `samyy009/protidesk` at [app.netlify.com](https://app.netlify.com).
2. Build command: `npm run build` • Publish directory: `dist`.
3. `public/_redirects` automatically handles SPA route refreshes.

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

## Pilot Launch Checklist (First 5 Stalls)
- [ ] Pick **1 dense office campus + 2–3 nearby gyms** (single 500m radius zone).
- [ ] Onboard **5 stalls** (mix of ₹50–₹80 sprout/egg carts and ₹90–₹180 oats/PB toast pop-ups).
- [ ] Complete **Weekly Hygiene Check** (gloves, covered prep, clean packaging, ₹100/yr basic FSSAI registration).
- [ ] Configure each vendor's **Walk-In Cash Buffer** and **Direct UPI ID** (`upi://pay`).
- [ ] Print & place each stall's **A5 QR Standee** from Partner/Admin Panel (*"Skip the Line — ₹0 Delivery Fee!"*).
- [ ] Run a 2-day dry run testing **Rain Mode (+1 pass rollover)**, **25% Clear-Out**, **Live GPS Pin relocation**, and **2 Mins Away audio chime**.
- [ ] Share the live URL in local gym noticeboards and office WhatsApp/Slack groups — track daily repeat rate, pickup wait time (<30s), and unsold food reduction (%).
