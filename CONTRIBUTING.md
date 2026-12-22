# Contributing to ProtiDesk

Welcome to the ProtiDesk team (`@samyy009` & `@NandeeshMN`).  
We follow a simple branch + Pull Request workflow so neither of us breaks `main` or hits avoidable merge conflicts.

## 1. Ground Rules (Locked ₹0 Stack)
- **Zero paid APIs:** Do not add paid Google Maps APIs, paid SMS providers, or paid payment gateways.
- **Keep it offline-friendly:** Always preserve the `localStorage` fallback when `frontend/.env` Supabase keys are empty.
- **Mobile-first:** Check changes at **360px width** (no horizontal scrolling) and keep Partner buttons large for one-hand use.
- **Secrets stay local:** Never commit `.env` or API keys (`.env` is in `.gitignore`). Share keys privately between developers.

## 2. Local Setup
Requires **Node.js >= 18**.

```bash
git clone https://github.com/samyy009/protidesk.git
cd protidesk/frontend
npm install
cp .env.example .env   # Optional: leave blank for Local Demo Mode
npm run dev
```

Demo PINs in local mode:
- **Partner App (`/partner`):** `1234`
- **Admin Panel (`/admin`):** `9999`

## 3. Branch & Pull Request Workflow
Never push directly to `main`.

```bash
# Start from latest main
git checkout main
git pull origin main

# Create a branch
git checkout -b feat/short-description   # or fix/..., docs/...

# Commit & push
git add .
git commit -m "feat: short summary"
git push -u origin feat/short-description
```

Then open a Pull Request on GitHub → the other developer reviews it → run **Merge pull request** → both pull `main`.

## 4. Suggested Ownership (to avoid conflicts)
- **Landing, Auth, Buyer App, Map, QR Standees & UI:** `frontend/src/pages/buyer/*`, `frontend/src/pages/auth/*`, `frontend/src/components/StallMap.jsx`, `frontend/src/components/QrStandeeModal.jsx`
- **Partner App, Admin Panel & Supabase/Services:** `frontend/src/pages/partner/*`, `frontend/src/pages/admin/*`, `backend/supabase/*`, `frontend/src/services/*`
- **Coordinate before editing together:** `frontend/src/App.jsx`, `frontend/src/data/mockStalls.js`, `frontend/package.json`

## 5. Before Opening a PR
- [ ] `cd frontend && npm run build` passes with zero errors
- [ ] Works with empty `frontend/.env` (`LOCAL` mode) and/or Supabase (`LIVE` mode)
- [ ] No horizontal overflow at `360px` width
- [ ] No secrets or `.env` files staged
