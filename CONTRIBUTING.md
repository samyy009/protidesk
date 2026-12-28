# ProtiDesk Team Workflow & Collaborator Guide

## Team Collaborators vs. External Contributors
- **Core Team (`@samyy009`, `@NandeeshMN`):** Work directly on `feature/*` branches in `https://github.com/samyy009/protidesk.git` (no separate repo needed).
- **External Open-Source Contributors:** **Fork** `https://github.com/samyy009/protidesk`, create a `feature/<task>` branch in your fork, and open a Pull Request into `main`. Never ask for `.env` credentials — the entire app runs in **`LOCAL` mode** (`localStorage`) out of the box.

## Role Split (Core Team)
| Developer | Owns | Responsibilities |
| --- | --- | --- |
| **`@NandeeshMN`** | **UI / UX Frontend** | `frontend/src/pages/*`, `frontend/src/components/*`, `frontend/src/i18n/*`, `frontend/src/index.css`, Tailwind polish |
| **`@samyy009`** *(Owner)* | **Database, Backend & Keep-Alive** | `backend/supabase/*`, `frontend/src/services/*`, `frontend/src/data/*`, `scripts/*`, RLS security, DB health, **reviews & merges PRs into `main`** |

---

## Step 1: Clone & Run Locally in 30 Seconds (`LOCAL` Mode)
```bash
# Core team: clone https://github.com/samyy009/protidesk.git
# External contributors: clone YOUR fork URL instead
git clone <repo-or-fork-url>
cd protidesk/frontend
npm install
npm run dev
```

*(Demo PINs in `LOCAL` mode: Partner `/partner` = `1234`, Admin `/admin` = `9999`. Never commit `.env` or secrets.)*

---

## Step 2: Always Sync `main` Before Working
```bash
git status
# If clean ("nothing to commit, working tree clean"):
git checkout main
git pull origin main
```

If you already started editing uncommitted files, **never** pull `main` directly—stash first:
```bash
git stash
git checkout main
git pull origin main
git stash pop
```

---

## Step 3: Create a `feature/<task-name>` Branch & Push
Never commit directly to `main`. Use clear branch names matching your task:
- `feature/buyer-app-mvp`
- `feature/partner-app-mvp`
- `feature/admin-panel`
- `feature/supabase-realtime`
- `feature/qr-standee-generator`
- `feature/backend-keepalive`

```bash
git checkout -b feature/your-task-name
git status
git add .
git commit -m "Describe the exact change made"
git push -u origin feature/your-task-name
```

*(Core team on Windows can also use the 1-command automated shipper: `npm run ship -- -Task "your-task" -Message "Describe change"`.)*

---

## Step 4: Open a Pull Request (Do NOT Merge Your Own PR)
1. Go to `https://github.com/samyy009/protidesk` → click **Compare & pull request**.
2. Set base **`main`** ← compare your branch (or your fork's branch).
3. Fill out both **`### Changes Made`** and **`### Testing`** *(never write only "Done", "Updated", or "Changes"—CI enforces this!)*.
4. Core team assigns reviewer (`@samyy009` for frontend/contributor PRs; `@NandeeshMN` for backend PRs) and notifies the team.
5. **Wait for CI + review & merge** into `main` by the repository owner.

---

## Strict Project Constraints (Must Pass)
- Keep stack **100% free (₹0 budget)** — zero paid Maps, payment gateway, or SaaS dependencies.
- Keep `PartnerApp` one-hand mobile friendly and verify `360px` mobile width has zero horizontal overflow.

---

## Quick Reference
| Action | Command |
| --- | --- |
| Run offline backend, queue & schema tests | `node scripts/verify-schema.mjs && node scripts/test-backend.mjs` |
| Check live Supabase DB & PostGIS health (requires `frontend/.env` or `.env`) | `cd frontend && npm run db:health` |
| Auto stash → pull `main` → branch → build → push → PR | `cd frontend && npm run ship -- -Task "my-task" -Message "feat: ..."` |
| Local production build verification | `cd frontend && npm run build` |
