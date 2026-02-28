# Solace — Setup Guide

## 1. Supabase Setup

1. Create a project at [supabase.com](https://supabase.com) and choose a region.
2. **Settings → API**: copy **Project URL** and **anon (public) key** into frontend `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Copy **service_role key** (secret) into backend `.env` as `SUPABASE_SERVICE_ROLE_KEY`. Set `SUPABASE_URL` to the same Project URL.
4. **Database → SQL Editor**: create a new query, paste the contents of `supabase/migrations/001_initial_schema.sql`, and run it.
5. **Authentication → URL Configuration**: set **Site URL** (e.g. `http://localhost:3000`). Add **Redirect URLs**: `http://localhost:3000/auth/callback` and your production URL (e.g. `https://your-app.vercel.app/auth/callback`).
6. **Authentication → Providers → Google**: enable Google and add your OAuth client ID and secret from Google Cloud Console. Set authorized redirect URI to the value Supabase shows (e.g. `https://<project-ref>.supabase.co/auth/v1/callback`).

## 2. Backend Setup

1. Copy `backend/.env.example` to `backend/.env` and fill at least `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
2. Add required AI and notification values:
   - `HUME_API_KEY`, `HUME_SECRET_KEY`
   - `GEMINI_API_KEY`
   - `GMAIL_USER`, `GMAIL_APP_PASSWORD`
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_EMAIL`
3. Optional operational values:
   - `ENABLE_JOBS=true` to run scheduler inside backend process
   - `JOB_TRIGGER_SECRET=<random-secret>` to protect manual job trigger endpoints
4. For billing (optional): configure Stripe env vars only when you are ready.
5. Run `npm run dev` from the `backend` folder. API runs at `http://localhost:3001`.

## 3. Frontend Setup

1. Copy `frontend/.env.local.example` to `frontend/.env.local` and set `NEXT_PUBLIC_SUPABASE_*` and `NEXT_PUBLIC_BACKEND_URL=http://localhost:3001`.
2. Set:
   - `NEXT_PUBLIC_HUME_CONFIG_ID` (base EVI config)
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
3. Restart frontend whenever env vars change.
4. Run `npm run dev` from the `frontend` folder. App runs at `http://localhost:3000`.

## 4. Hume Personas / Voice

Solace uses:
- one base EVI config (`NEXT_PUBLIC_HUME_CONFIG_ID`)
- per-persona voice override via `voiceId`

So `personas.hume_config_id` currently stores voice IDs from Hume Voice Library.

## 5. Notifications Jobs

- Daily and weekly jobs can be run automatically if `ENABLE_JOBS=true`.
- Manual QA trigger endpoints (protected by `JOB_TRIGGER_SECRET` if set):
  - `POST /api/notifications/run-daily`
  - `POST /api/notifications/run-weekly`

## 6. Stripe (Optional / Later)

Stripe integration is scaffolded but requires account setup before use:
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- price IDs in backend/frontend env
- webhook endpoint configuration
