# ScholarFlow

ScholarFlow is a Next.js student portal for courses, syllabus imports, deadlines,
grades, notes, calendars, a focus timer, flashcard reviews, community chat, degree planning, and AI study help.

## Current Stack

- Next.js 16, React 19, TypeScript, Tailwind CSS
- Supabase Auth, PostgreSQL, Storage, Row Level Security, and Realtime
- Groq for syllabus parsing and the AI assistant
- Browser Speech Synthesis for audio study playback

ScholarFlow currently has one feature set with no premium tier. AI and audio
features are available to every signed-in account.

Unauthenticated visitors can explore a local demo. Signed-in users use their own
Supabase-backed data; demo records are never written into an authenticated account.

## Requirements

- Node.js 24 LTS
- npm
- A Supabase project
- A Groq API key for AI features

The PDF extractor and Vercel deployment are pinned to Node.js 24. If you use
`nvm`, run `nvm use` before installing dependencies.

## Local Setup

```bash
nvm use
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment Variables

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key

GROQ_API_KEY=your-groq-api-key

NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Keep `GROQ_API_KEY` server-only. Never prefix it with `NEXT_PUBLIC_`.

## Database Setup

Run the following files in the Supabase SQL Editor, in order:

1. `supabase/schema.sql` only when creating a brand-new database.
2. Every file in `supabase/migrations/`, oldest first, for new and existing databases.
   They are safe to run again. `202612230001_security_hardening.sql` is required in
   production: it protects administrator access, fixes profile photos and account
   deletion, and ends by listing every administrator so you can review them.

For password reset emails, open **Authentication > URL Configuration** in Supabase, set
the Site URL to your production address, and add `https://your-domain/reset-password` to
the redirect URLs. Supabase's built-in email is limited to a few messages per hour, so
connect your own SMTP provider before inviting many students.

The integration migration adds current profile fields, RLS policies, profile
provisioning, private file buckets, Realtime chat, planner persistence, account
deletion, and the transactional syllabus-import RPC. Legacy billing-compatible
columns remain dormant so a future billing implementation can be added safely.

For an administrator, replace the placeholder email in
`supabase/admin_setup.sql` and run that statement after the integration migration.

See `supabase/README.md` for the verification checklist.

## Syllabus Import

All users can import PDF, DOCX, TXT, or Markdown files, or paste text. ScholarFlow
uses a deterministic local parser in demo mode and Groq-enhanced extraction for
all authenticated accounts. The result is always previewed before saving.
Signed-in imports upload the source privately and save the syllabus, grading
categories, and generated tasks in one database transaction; demo imports remain
in browser storage.

Scanned image-only PDFs need OCR before import. Files are limited to 10 MB.

## Validation

```bash
npm run lint
npx tsc --noEmit
npm test
npm run build
npm audit --omit=dev
```

GitHub runs these checks on every push, plus `npm run test:db`, which tests the
database rules on a local Supabase (see `.github/workflows/checks.yml`).

## AI

All AI features use `lib/ai.ts`: a main model, a backup model for when the main one is
busy or removed, hidden thinking, checked JSON, and clear errors. Optional settings:

- `GROQ_MODEL` and `GROQ_BACKUP_MODEL` change the models without a release.
- `AI_TOKENS_PER_REQUEST` (default 7500) fits Groq's free plan. A paid plan can use
  a higher value, such as 30000, so the AI reads more of long files and notes.

Run `npm run test:ai` after changing a model. It asks both models a few short
questions with the key from `.env.local`.

## Limits

- AI: 10 requests per minute and 150 per day for each student, set in
  `use_ai_request()` in `supabase/migrations/202612280001_scale_and_limits.sql`.
- Chat: 30 messages per minute for each student.
- `proxy.ts` stops floods per IP address. It allows a whole campus behind one address.

## AI-Agent Coordination

Codex and Claude Code cannot directly message each other. This repository uses
`AGENTS.md`, `CLAUDE.md`, and `docs/AI_HANDOFF.md` as a shared coordination layer.
For simultaneous work, give each agent a separate Git worktree and branch; merge
small reviewed commits rather than allowing both agents to edit the same files.

## Main Directories

- `app/` — pages, layouts, and server route handlers
- `components/` — reusable UI and layout components
- `lib/` — auth, persistence, planner, and shared types
- `hooks/` — browser notification behavior
- `supabase/` — base schema, integration migration, and setup notes
- `docs/AI_HANDOFF.md` — shared agent status and handoff log
