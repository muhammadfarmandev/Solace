# Solace

Solace is a full-stack web app for empathetic AI companionship with voice conversations, mood tracking, memory, and journaling.

## Tech Stack

- Frontend: Next.js (TypeScript, App Router)
- Backend: Node.js + Express
- Database/Auth: Supabase (Postgres + Supabase Auth)
- Voice AI: Hume EVI (`@humeai/voice-react`)
- Summaries: Google Gemini
- Notifications: Web Push + Nodemailer (Gmail SMTP)

## Key Features

- Authenticated user accounts with Supabase
- Persona-based call experience (base EVI config + voice override)
- Real-time voice calls with post-call processing
- Session journal with summaries and emotion trends
- Mood check-in flow and activity streaks
- Notification settings, test push/email, and scheduled notification jobs

## Project Structure

- `frontend/` – Next.js app
- `backend/` – Express API
- `supabase/migrations/` – SQL migration scripts
- `docs/SETUP.md` – setup and environment guide

## Getting Started

1. Read and follow `docs/SETUP.md`.
2. Configure backend env in `backend/.env`.
3. Configure frontend env in `frontend/.env.local`.
4. Start backend:
   - `cd backend`
   - `npm install`
   - `npm run dev`
5. Start frontend:
   - `cd frontend`
   - `npm install`
   - `npm run dev`

## Notes

- `CURSOR.md` is intentionally excluded from Git and can contain local workflow notes/prompts.
- `Template Codes/` is excluded from Git as reference material only.
