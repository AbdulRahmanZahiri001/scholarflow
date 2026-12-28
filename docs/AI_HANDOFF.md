# AI Handoff

This file coordinates Codex and Claude Code through the repository. It is not a
live chat or a lock service.

## Working Agreement

1. Use one Git worktree and branch per agent.
2. Before editing, add a short entry under **Active Work** with the files owned.
3. Keep commits small and share commit hashes through **Completed Work**.
4. Remove the active entry after handoff or merge.
5. If both agents need the same file, sequence the work instead of editing it concurrently.

## Active Work

- 2026-09-01 — Codex is repairing shared document extraction used by Podcast,
  Courses, Notes, and Flashcards. Owned files: `app/api/extract-pdf/route.ts`,
  `app/api/podcast/route.ts`, `app/(dashboard)/notes/page.tsx`, `package.json`,
  `package-lock.json`, `next.config.ts`, `README.md`, and `.nvmrc`.

## Completed Work

- 2026-12-28: Claude Code, branch `fix-podcast-leave-page`: the Podcast page
  keeps the chosen file, pasted text and a running generation when you open
  another page, and says when an episode is ready (`lib/podcast-studio.ts`).
  Natural AI voices from Groq (`canopylabs/orpheus-v1-english`, three women's
  and three men's voices) through `/api/podcast/voice`, with a picker for each
  host and browser voices as the free choice (`lib/podcast-voices.ts`). Volume
  changes at once. Run `202612280003_voice_limits.sql` (30,000 characters a
  day and 40 pieces a minute per student) before relying on AI voices; until
  then a per-server limit applies. `next.config.ts` gained `media-src 'self'
  blob:`. Lint, TypeScript, `npm test` (51), build and audit pass. Tested in
  the browser in demo mode with stand-ins for Groq, not the real voices.

- 2026-12-28: Claude Code, branch `worktree-overnight-review`, merged into
  `main` through pull request #2 (`54fa291`) and deployed to production: a command
  palette (Ctrl or Cmd+K) with search, plain-language quick add and keyboard
  shortcuts; links that open an exact task, note, course or day; course
  details with editing; a Weekly Review page (`/insights`); a Citation Builder
  (`/citations`); dashboard exam countdown, weekly focus goal and getting-started
  list, and Today's plan; bulk task actions (including Move to tomorrow) and
  Undo for deleting tasks and notes; device
  preferences (theme, text size, reduced motion) and data export; page error
  and loading screens; server checks on sign-up input. Fixed demo dates stuck
  in July 2026, three different grade scales, and class times read as AM. No
  database change. Lint, TypeScript, `npm test` (41), build and audit pass;
  checked in the browser in demo mode, light and dark, desktop and phone.
  It lightly edited three files that the 2026-09-01 Codex entry lists:
  `app/(dashboard)/notes/page.tsx` (undo, copy, Markdown download),
  `package.json` (test list only) and `next.config.ts` (one development CSP
  line). Codex: rebase on `main` before continuing that work.

- 2026-12-27: Claude Code rebuilt the AI on `lib/ai.ts` (backup model, thinking,
  token budget) and made the assistant use courses, deadlines, grades, notes and
  attached files. Run `202612280002_note_search.sql` before deploying. Tested
  with a strict stand-in for Groq; run `npm run test:ai` with the real key.
- 2026-12-27: Claude Code prepared for 1,000+ students and tested with 1,500 on a
  local Supabase: smaller data loads, paged chat, AI limits per student, stricter
  rules, automatic tests (`npm test`, `npm run test:db`) and GitHub checks. Run
  `202612280001_scale_and_limits.sql` before deploying.
- 2026-12-27: Claude Code added saved AI chats, spaced flashcard reviews, a focus
  timer (`/focus`), and calendar export, plus one green color system. Run
  `202612270001_study_features.sql` before deploying. Also fixed the study streak
  around the 10th of a month, flashcard hints, long AI chats, and doubled
  pop-up messages. Lint, TypeScript, build and audit pass; features were tested
  on a local Supabase with a stand-in for Groq.
- 2026-12-23: Claude Code prepared ScholarFlow for release: database rules
  (`202612230001_security_hardening.sql`, run it before deploying), password
  reset, reliable syllabus imports with local dates, saved task scores and
  flashcards, support chat (`/support` and the admin page), calendar link import,
  dark mode, app icons, and layouts from 320 to 2560 pixels. Lint, TypeScript,
  build and audit pass. Every feature was tested on a local Supabase with two
  accounts; Groq was a stand-in, and Safari was not available for testing.
- 2026-12-23: Claude Code updated Next.js to 16.5.3 and patched the other
  packages flagged by `npm audit` (`421bf95`), kept the app working without
  Supabase keys (`ed14a2a`), counted background link fetches apart from page
  loads in the rate limit (`137719c`), fixed the `courses` lint error
  (`8acfb93`), matched the dashboard week letters to their dates
  (`d464820`), and required sign in on the AI routes (`3ef6595`). Lint, TypeScript, the production build, and
  `npm audit --omit=dev` pass. Browser checks covered every page signed in and
  signed out with local stand-ins for Supabase and Groq, not real accounts.
- 2026-08-21 — Codex replaced the Academic Planner's dummy universities,
  majors, courses, instructors, grades, and schedules with a source-backed
  Memorial program directory, a verified 2025–2026 Computer Science B.Sc.
  map, honest manual mode for unmapped programs, and an original
  prerequisite/corequisite/credit-load constraint engine. Planner ESLint,
  TypeScript, engine smoke tests, production build, and dependency audit pass;
  repository-wide lint remains blocked by unrelated `community` and
  `study-planner` errors.
- 2026-08-12 — Codex repaired Supabase persistence, syllabus import, auth/profile
  settings, calendar, grades, planner, notifications, realtime chat, Stripe
  subscriptions, API authorization, Next.js 16 migration, and project validation.
- 2026-08-12 — Codex removed bundled mobile secrets, upgraded the Expo preview to
  SDK 57, aligned dependencies, and validated its TypeScript and web bundle.
- 2026-08-12 — Codex repaired demo/free syllabus imports with a deterministic
  fallback parser, unauthenticated PDF/DOCX extraction, native PDF package
  externalization, same-file retries, and browser-tested local persistence.
- 2026-08-12 — Codex removed the premium tier and Stripe runtime, unlocked
  AI/audio/syllabus features for every account, redirected the old pricing page,
  and browser-tested the free product surfaces without hydration errors.

## Validation Baseline

- `npm run lint`
- `npx tsc --noEmit`
- `npm run build`
- `npm audit --omit=dev`
