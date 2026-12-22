# ProtiDesk — Fresh Local Street Food

A **₹0-budget, pure-connector Progressive Web App (PWA)** connecting busy **5-day office commuters** and **6-day gym members** with hygienic, affordable local street-food micro-vendors across Tier 1 & Tier 2 cities.

> Zero dark stores • Zero delivery fleet fees • Zero paid Maps or payment gateway APIs • Direct Vendor UPI

---

## Project Structure

```text
protidesk/
├── frontend/                   # React 18 + Vite + Tailwind CSS PWA
│   ├── public/                 # Static icons, food photos, manifest, service worker
│   │   ├── icons/
│   │   ├── images/
│   │   ├── _redirects
│   │   ├── manifest.json
│   │   └── sw.js
│   ├── src/
│   │   ├── components/         # Shared UI components & modals
│   │   ├── data/               # Mock seed data & Stitch catalog helpers
│   │   ├── i18n/               # EN / HI / KN translations
│   │   ├── pages/
│   │   │   ├── admin/          # AdminPanel.jsx
│   │   │   ├── auth/           # LoginPage.jsx, RegisterPage.jsx
│   │   │   ├── buyer/          # LandingPage.jsx, BuyerApp.jsx, StallPage.jsx
│   │   │   └── partner/        # PartnerApp.jsx
│   │   ├── services/           # Supabase client, Auth, Realtime, Weather, Offline sync
│   │   ├── utils/              # Geo distance & CSV export utilities
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   ├── vercel.json
│   └── vite.config.js
├── backend/                    # Database schemas & migrations (Supabase BaaS)
│   └── supabase/
│       ├── schema.sql          # Core tables, PostGIS RPCs, RLS & Realtime publication
│       └── migrations/
│           └── automations.sql # Prep forecast view & Dead-Man's Switch function
├── .github/workflows/ci.yml
├── .gitignore
├── CONTRIBUTING.md
└── README.md
```

> **Backend Architecture Note:** ProtiDesk uses **Supabase** directly for authentication, PostgreSQL/PostGIS database, and Realtime subscriptions. No separate Node.js/Express server is needed right now, so `backend/` houses database schemas and migrations while the Supabase client stays in `frontend/src/services/supabaseClient.js`.

---

## Finalized ₹0 Tech Stack
| Layer | Choice | Version / Plan |
| --- | --- | --- |
| **Runtime** | Node.js | `>= 18.0.0` |
| **Frontend & Build** | React + Vite | `react ^18.3.1`, `vite ^6.0.3` |
| **Styling & Icons** | Tailwind CSS + Lucide | `tailwindcss ^3.4.16`, `lucide-react ^0.460.0` |
| **Routing** | React Router | `react-router-dom ^7.18.8` |
| **Maps & Geofencing** | Leaflet + OpenStreetMap (CSS bundled offline) | `leaflet ^1.9.4` (₹0, no API key) |
| **Directions** | Google Maps URL deep-link | Free (`https://www.google.com/maps/dir/...`) |
| **Weather / Rain Alerts** | Open-Meteo API | Free (no API key or card) |
| **QR Codes & Direct UPI** | `qrcode.react` + `upi://pay` deep-links | `^4.2.0` (₹0 gateway fees) |
| **Backend, DB & Auth** | Supabase (PostgreSQL + PostGIS + Realtime + Auth) | `@supabase/supabase-js ^2.120.1` (Free Tier) + `localStorage` offline fallback |
| **Audio Alerts** | Browser Web Audio API | Built-in (no external MP3s) |
| **PWA & Offline Sync** | Web Manifest + Service Worker (`frontend/public/sw.js`) + Queue | Built-in |
| **Hosting** | Vercel (Root Directory: `frontend`) / Netlify | Free Tier |
| **Multi-Language** | Custom lightweight i18n (`frontend/src/i18n/translations.js`) | English, हिन्दी, ಕನ್ನಡ |

> See [CONTRIBUTING.md](CONTRIBUTING.md) for the team workflow (`@samyy009` & `@NandeeshMN`).

---

## Routes & Core Roles
| Route | Role | Local Demo PIN | Highlights |
| --- | --- | --- | --- |
| `/` | **Landing Page** | Open | Public Stitch marketing page with popular picks, how it works & auth CTAs |
| `/register` | **Register** | Open | Buyer account registration (Supabase Auth + localStorage fallback) |
| `/login` | **Login** | Open | Mobile/email login with password visibility toggle & reset flow |
| `/marketplace` (`/buyer`) | **Buyer Marketplace** | Open | Search, 6 categories, Nearby Stalls, Featured Items, `My Usual Routine`, Routine Passes, Direct UPI Pay & OSM Map |
| `/stall/:id` | **Direct Stall QR Page** | Open | Dedicated stall menu opened when commuters scan a countertop QR standee |
| `/partner` | **ProtiDesk Partner** | `1234` | Batch-Prep Summary, Stock Counter + Walk-In Buffer, Offline Sync Queue, Live GPS Pin, Rain Mode, 25% Clear-Out, Emergency Close, QR Standee |
| `/admin` | **Admin Panel** | `9999` | Stall Approval & Hygiene Checklist, Geofence Map Manager, Waste Metrics, Dead-Man's Switch, QR Standees |

---

## Local Development

```bash
cd frontend
npm install
npm run dev
```

To test the production build:
```bash
cd frontend
npm run build
npm run preview
```

---

## Free Supabase Setup (Live Multi-Phone Sync)
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New Query**, paste the contents of [`backend/supabase/schema.sql`](backend/supabase/schema.sql), and click **Run**.
   - Enables `postgis` and `pgcrypto`
   - Creates `users`, `zones`, `stalls`, `menu_items`, `routine_passes`, `orders`, and `daily_inventory_logs`
   - Adds RPC functions: `get_nearby_stalls(user_lat, user_lng, radius_meters)` and `handle_rain_rollover(target_stall_id)`
   - Enables Row Level Security (RLS) policies and Realtime publication on `stalls`, `menu_items`, and `orders`
3. Optionally run [`backend/supabase/migrations/automations.sql`](backend/supabase/migrations/automations.sql) after `schema.sql` for the morning prep forecast view and Dead-Man's Switch function.
4. Copy `frontend/.env.example` to `frontend/.env` and fill in your Supabase keys:
   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-key
   ```
5. Restart `npm run dev` inside `frontend/`. When connected, live Realtime sync activates automatically.

*(If `frontend/.env` is left empty, the entire app stays 100% functional using `localStorage` fallback!)*

---

## Free Production Deployment (Vercel / Netlify)
### Option A: Vercel (Free Tier)
1. Push this repo to `https://github.com/samyy009/protidesk`.
2. Import the repo at [vercel.com/new](https://vercel.com/new).
3. Set **Root Directory** to `frontend`.
4. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Environment Variables (optional for demo mode).
5. Click **Deploy**. `frontend/vercel.json` handles SPA routing so `/marketplace`, `/login`, `/register`, `/partner`, `/admin`, and `/stall/:id` never 404 on refresh.

### Option B: Netlify (Free Tier)
1. Import `samyy009/protidesk` at [app.netlify.com](https://app.netlify.com).
2. Base directory: `frontend` • Build command: `npm run build` • Publish directory: `dist`.
3. `frontend/public/_redirects` automatically handles SPA route refreshes.
