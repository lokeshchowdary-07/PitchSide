# Pitchside — Production Deployment Guide

This guide covers deploying **Pitchside** using:

- **Database:** Neon PostgreSQL
- **Backend (`backend/`):** Render (Web Service — Node.js + Express + Socket.io + Prisma)
- **Frontend (`frontend/`):** Vercel (Vite + React + TypeScript)
- **Source Control:** GitHub

---

## Architecture Overview

```text
GitHub Repository (monorepo: /frontend + /backend)
   ├── Vercel (Root Directory: frontend)  --->  https://<your-app>.vercel.app
   │      VITE_API_URL / VITE_SOCKET_URL  --->  https://<your-api>.onrender.com
   └── Render (Root Directory: backend)   --->  https://<your-api>.onrender.com
          DATABASE_URL                    --->  Neon PostgreSQL (?sslmode=require)
          CORS_ORIGIN                     --->  https://<your-app>.vercel.app
```

---

## 1. Pre-Deployment Checklist (Git & Secrets)

1. Confirm no `.env` files are tracked or committed in Git:
   - Root `.gitignore` excludes `.env`, `.env.*`, `dist/`, `node_modules/`, `generated/`, and `*.tsbuildinfo`, while keeping `.env.example` files tracked.
   - Generate a fresh, high-entropy `JWT_SECRET` for production (do **not** reuse local secrets):
     ```bash
     node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
     ```
2. Push your repository to **GitHub**.

---

## 2. Configure Neon PostgreSQL

1. Create a new project in [Neon](https://neon.tech) (select a region close to your Render service).
2. Open **Connection Details** in your Neon dashboard.
3. Copy the **Direct connection string** (ensure **Connection pooling** is toggled **OFF**, so the hostname does **not** end with `-pooler` and includes `?sslmode=require`):
   ```text
   postgresql://<USER>:<PASSWORD>@ep-<id>.<region>.aws.neon.tech/<DB_NAME>?sslmode=require
   ```
   > **Note:** Render runs a persistent Node.js Web Service (not serverless functions), and `prisma migrate deploy` requires advisory locks supported directly on Neon's unpooled/direct connection string.

---

## 3. Execute Prisma Migrations Safely in Production

Pitchside uses **Prisma Migrate** (`backend/prisma/migrations/`). **Do not** use `prisma db push` in production.

### Option A: Run migrations during Render Build / Pre-Deploy (Recommended)

Include `npx prisma migrate deploy` in Render's **Pre-Deploy Command** (if available on your Render plan) or at the end of your Render **Build Command** once `DATABASE_URL` is set in Render's Environment Variables:

```bash
npm ci --include=dev && npm run build && npx prisma migrate deploy
```

### Option B: Run migrations manually against Neon before starting Render

From `backend/`, point `DATABASE_URL` to your Neon Direct connection string and run:

```bash
cd backend
DATABASE_URL="postgresql://<USER>:<PASSWORD>@ep-<id>.<region>.aws.neon.tech/<DB_NAME>?sslmode=require" npx prisma migrate deploy
```

Check migration status at any time with:

```bash
npx prisma migrate status
```

> **Note for an existing local dev database that used `prisma db push` earlier:**  
> If your existing local database already contains the post-`20260814102641_match_enums` schema changes, mark the reconciliation migration as applied once on that local DB before running `migrate deploy`:
> ```bash
> npx prisma migrate resolve --applied 20261202000000_sync_schema_to_production
> ```
> On a brand-new Neon database, simply run `npx prisma migrate deploy` directly (no `resolve` step needed).

---

## 4. Deploy Backend on Render (`backend/`)

1. In [Render](https://render.com), click **New + -> Web Service** and connect your GitHub repository.
2. Configure the service settings:
   - **Name:** `pitchside-api` (or your preferred name)
   - **Root Directory:** `backend`
   - **Runtime:** `Node`
   - **Build Command:**
     ```bash
     npm ci --include=dev && npm run build && npx prisma migrate deploy
     ```
     *(If you run migrations manually or via Render Pre-Deploy Command instead, use `npm ci --include=dev && npm run build`.)*
   - **Start Command:**
     ```bash
     npm start
     ```
     *(Executes `node dist/app.js`, binding to `0.0.0.0` on `process.env.PORT`.)*
   - **Health Check Path:** `/health`
3. Add **Environment Variables** in Render (see `backend/.env.example`):

   | Key | Value / Example | Required | Purpose |
   | --- | --- | --- | --- |
   | `NODE_ENV` | `production` | Yes | Enables production security checks (strict `JWT_SECRET` and CORS enforcement) |
   | `DATABASE_URL` | `postgresql://...?sslmode=require` | Yes | Neon PostgreSQL direct connection string |
   | `JWT_SECRET` | `<generated 64+ char secret>` | Yes | Signs & verifies auth JWTs (`app` fails fast in production if missing) |
   | `CORS_ORIGIN` | `https://your-app.vercel.app` | Yes | Comma-separated allowed frontend origins for REST + Socket.io |
   | `CORS_ALLOW_VERCEL_PREVIEWS` | `false` (or `true`) | No | Set `true` if you want `https://*.vercel.app` preview URLs allowed |
   | `PORT` | *(leave unset on Render)* | Auto | Render injects `PORT` automatically |

4. Deploy and verify the health endpoint once live:
   - Visit `https://<your-render-service>.onrender.com/health` -> expects HTTP `200` `{"status":"ok"}`.

---

## 5. Deploy Frontend on Vercel (`frontend/`)

1. In [Vercel](https://vercel.com), click **Add New -> Project** and import your GitHub repository.
2. Configure the build settings:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **SPA Routing:** Configured automatically via `frontend/vercel.json` (rewrites all React Router paths to `/index.html`).
3. Add **Environment Variables** in Vercel (see `frontend/.env.example`):

   | Key | Value / Example | Required | Purpose |
   | --- | --- | --- | --- |
   | `VITE_API_URL` | `https://<your-render-service>.onrender.com` | Yes | Backend base URL for Axios API requests (no trailing slash) |
   | `VITE_SOCKET_URL` | `https://<your-render-service>.onrender.com` | No | Optional Socket.io server URL; defaults to `VITE_API_URL` |

4. Click **Deploy**.

---

## 6. Connect Frontend and Backend

After Vercel finishes its first deploy, Vercel assigns your production domain (e.g. `https://pitchside-frontend.vercel.app`):

1. Copy your exact Vercel production URL (without a trailing slash).
2. In **Render -> Environment Variables**, set `CORS_ORIGIN` to that exact domain:
   ```text
   https://pitchside-frontend.vercel.app
   ```
   *(If you later attach a custom domain, add both comma-separated: `https://pitchside-frontend.vercel.app,https://app.yourdomain.com`.)*
3. Trigger a redeploy / restart of the Render backend so it picks up the updated `CORS_ORIGIN`.
4. Verify end-to-end:
   - Open your Vercel URL.
   - Sign in or load Match Hub (confirms REST `GET /matches` + CORS).
   - Open a live match or scoring console and score a ball (confirms Socket.io cross-origin WebSocket/polling connection).

---

## Troubleshooting

- **CORS error in browser console:** Verify `CORS_ORIGIN` in Render matches your browser origin (`https://...`) exactly with no trailing slash, or set `CORS_ALLOW_VERCEL_PREVIEWS=true` for preview URLs.
- **404 when refreshing `/matches/:id` or `/teams` on Vercel:** Ensure `frontend/vercel.json` is committed inside `frontend/` and Root Directory on Vercel is set to `frontend`.
- **Render build fails with TypeScript missing:** Ensure Render Build Command includes `--include=dev` (`npm ci --include=dev && npm run build`) so `devDependencies` (`typescript`, `@types/*`) install even when `NODE_ENV=production` is set.
- **Cold start delay on Render Free tier:** Free Render instances spin down after 15 minutes of inactivity; the first request after sleep can take ~30–50 seconds.
