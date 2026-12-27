-- ScholarFlow study features: saved AI chats, flashcard reviews and focus sessions.
-- Run after the earlier migrations. Safe to run more than once.

-- 1. Saved AI chats -----------------------------------------------------------
create table if not exists public.ai_chats (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  messages jsonb not null check (jsonb_typeof(messages) = 'array' and pg_column_size(messages) < 1000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_ai_chats_student on public.ai_chats(student_id, updated_at desc);
alter table public.ai_chats enable row level security;
revoke all on public.ai_chats from anon;
grant select, insert, update, delete on public.ai_chats to authenticated;
drop policy if exists "Own AI chats only" on public.ai_chats;
create policy "Own AI chats only" on public.ai_chats
  for all
  using (auth.uid() = student_id)
  with check (auth.uid() = student_id);

-- 2. Flashcard reviews: { "<card number>": { "box": 0-5, "due": "<date>" } } -----
alter table public.flashcard_decks add column if not exists reviews jsonb not null default '{}'::jsonb;
alter table public.flashcard_decks drop constraint if exists flashcard_decks_reviews_check;
alter table public.flashcard_decks add constraint flashcard_decks_reviews_check
  check (jsonb_typeof(reviews) = 'object' and pg_column_size(reviews) < 100000);
grant update (reviews) on public.flashcard_decks to authenticated;

-- 3. Focus sessions -----------------------------------------------------------
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  minutes integer not null check (minutes between 1 and 240),
  started_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_study_sessions_student on public.study_sessions(student_id, started_at desc);
alter table public.study_sessions enable row level security;
revoke all on public.study_sessions from anon;
grant select, insert, delete on public.study_sessions to authenticated;
drop policy if exists "Own study sessions only" on public.study_sessions;
create policy "Own study sessions only" on public.study_sessions
  for all
  using (auth.uid() = student_id)
  with check (
    auth.uid() = student_id
    and (course_id is null or exists (
      select 1 from public.courses
      where courses.id = study_sessions.course_id and courses.student_id = auth.uid()
    ))
  );
