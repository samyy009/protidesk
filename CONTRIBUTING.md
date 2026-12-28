# ProtiDesk Team Workflow & Collaborator Guide

> **Important:** Everyone works on the common repository (`https://github.com/samyy009/protidesk.git`). Do **NOT** create a separate fork or separate repo.

## Team Role Split
| Developer | Owns | Responsibilities |
| --- | --- | --- |
| **`@NandeeshMN`** | **UI / UX Frontend** | `src/pages/*`, `src/components/*`, `src/i18n/*`, `src/index.css`, Tailwind polish |
| **`@samyy009`** *(Owner)* | **Database, Backend & Keep-Alive** | `supabase/*`, `src/services/*`, `src/data/*`, RLS security, DB health, **reviews & merges PRs into `main`** |

---

## Step 1: First-Time Clone
```bash
git clone https://github.com/samyy009/protidesk.git
cd protidesk
npm install
code .
```

*(Optional: copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` — share keys privately, never commit `.env`.)*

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

*(Or use the 1-command automated shipper on Windows: `npm run ship -- -Task "your-task" -Message "Describe change"`!)*

---

## Step 4: Open a Pull Request (Do NOT Merge Your Own PR)
1. Go to `https://github.com/samyy009/protidesk` → click **Compare & pull request**.
2. Set base **`main`** ← compare **`feature/your-task-name`**.
3. Fill out both **`### Changes Made`** and **`### Testing`** *(never write only "Done", "Updated", or "Changes"—CI enforces this!)*.
4. Assign reviewer (`@samyy009` for frontend PRs; `@NandeeshMN` for backend PRs) and notify the team.
5. **Wait for review & merge** into `main` by the repository owner.

---

## Quick Reference
| Action | Command |
| --- | --- |
| Check Supabase DB & PostGIS health | `npm run db:health` |
| Auto stash → pull `main` → branch → build → push → PR | `npm run ship -- -Task "my-task" -Message "feat: ..."` |
| Local build verification | `npm run build` |
