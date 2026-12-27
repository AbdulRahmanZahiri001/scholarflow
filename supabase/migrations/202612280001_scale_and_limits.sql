-- ScholarFlow for 1,000+ students: speed, usage limits and stricter rules.
-- Run after the earlier migrations. Safe to run more than once.

-- 1. Indexes for the lists every student loads ----------------------------------
create index if not exists idx_notes_author on public.notes(author_id, updated_at desc);
create index if not exists idx_notes_shared on public.notes(updated_at desc) where type = 'shared';
create index if not exists idx_audio_student on public.audio_study_items(student_id, created_at desc);
create index if not exists idx_grade_entries_student on public.grade_entries(student_id);
create index if not exists idx_tasks_course on public.tasks(course_id);
create index if not exists idx_room_members_student on public.room_members(student_id);
create index if not exists idx_chat_messages_sender on public.chat_messages(sender_id, created_at desc);
create index if not exists idx_profiles_created on public.student_profiles(created_at desc);

-- 2. Row rules that read the signed-in student once per query, not once per row ----
do $$
declare
  item record;
begin
  for item in
    select * from (values
      ('student_profiles', 'Own profile only', 'id'),
      ('courses', 'Own courses only', 'student_id'),
      ('tasks', 'Own tasks only', 'student_id'),
      ('grade_entries', 'Own grades only', 'student_id'),
      ('calendar_events', 'Own calendar', 'student_id'),
      ('academic_plans', 'Own plan only', 'student_id'),
      ('reminders', 'Own reminders only', 'student_id'),
      ('audio_study_items', 'Own audio only', 'student_id'),
      ('flashcard_decks', 'Own flashcards only', 'student_id'),
      ('ai_chats', 'Own AI chats only', 'student_id')
    ) as policies(table_name, policy_name, owner_column)
  loop
    execute format('drop policy if exists %I on public.%I', item.policy_name, item.table_name);
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select auth.uid()) = %I) with check ((select auth.uid()) = %I)',
      item.policy_name, item.table_name, item.owner_column, item.owner_column
    );
  end loop;
end
$$;

drop policy if exists "Admin reads all profiles" on public.student_profiles;
create policy "Admin reads all profiles" on public.student_profiles
  for select to authenticated using ((select public.is_current_user_admin()));

drop policy if exists "Own or public notes" on public.notes;
create policy "Own or public notes" on public.notes
  for select to authenticated using ((select auth.uid()) = author_id or type = 'shared');

drop policy if exists "Read own support chat" on public.support_messages;
create policy "Read own support chat" on public.support_messages
  for select to authenticated
  using (student_id = (select auth.uid()) or (select public.is_current_user_admin()));

-- 3. Room member counts without downloading every membership ----------------------
create or replace function public.room_member_counts()
returns table (room_id uuid, members bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select room_members.room_id, count(*) from public.room_members group by room_members.room_id;
$$;
revoke all on function public.room_member_counts() from public, anon;
grant execute on function public.room_member_counts() to authenticated;

-- 4. Admin numbers for any number of students --------------------------------------
create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_current_user_admin() then
    raise exception 'Administrators only' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'total', count(*),
      'newThisWeek', count(*) filter (where created_at > now() - interval '7 days'),
      'universities', count(distinct university_name),
      'admins', count(*) filter (where is_admin)
    ) from public.student_profiles
  );
end;
$$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

-- 5. AI limits per student ----------------------------------------------------------
-- Counted here because every server instance has its own memory.
create table if not exists public.ai_usage (
  student_id uuid primary key references auth.users(id) on delete cascade,
  day date not null default current_date,
  day_count integer not null default 0,
  minute timestamptz not null default date_trunc('minute', now()),
  minute_count integer not null default 0
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

create or replace function public.use_ai_request()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  per_minute constant integer := 10;
  per_day constant integer := 150;
  usage public.ai_usage;
begin
  if auth.uid() is null then
    raise exception 'Sign in to use AI' using errcode = '42501';
  end if;

  insert into public.ai_usage as current_usage (student_id, day_count, minute_count)
  values (auth.uid(), 1, 1)
  on conflict (student_id) do update set
    day_count = case when current_usage.day = current_date then current_usage.day_count + 1 else 1 end,
    day = current_date,
    minute_count = case when current_usage.minute = date_trunc('minute', now()) then current_usage.minute_count + 1 else 1 end,
    minute = date_trunc('minute', now())
  returning * into usage;

  if usage.day_count > per_day then return 'day'; end if;
  if usage.minute_count > per_minute then return 'minute'; end if;
  return 'ok';
end;
$$;
revoke all on function public.use_ai_request() from public, anon;
grant execute on function public.use_ai_request() to authenticated;

-- 6. Chat messages: real names, real times, no flooding -------------------------------
create or replace function public.guard_chat_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    return new;
  end if;
  if (
    select count(*) from public.chat_messages
    where sender_id = auth.uid() and created_at > now() - interval '1 minute'
  ) >= 30 then
    raise exception 'You are sending messages too fast. Please wait a minute.';
  end if;
  if char_length(new.content) > 4000 then
    raise exception 'This message is too long (4,000 characters at most).';
  end if;
  new.created_at := now();
  if new.type = 'system' then
    new.sender_name := 'System';
    new.content := left(new.content, 200);
  else
    select coalesce(nullif(btrim(name), ''), 'Student') into new.sender_name
    from public.student_profiles where id = auth.uid();
    new.sender_name := coalesce(new.sender_name, 'Student');
  end if;
  return new;
end;
$$;
drop trigger if exists guard_chat_message on public.chat_messages;
create trigger guard_chat_message
  before insert on public.chat_messages
  for each row execute procedure public.guard_chat_message();

create or replace function public.guard_support_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not new.from_admin and (
    select count(*) from public.support_messages
    where student_id = new.student_id and not from_admin and created_at > now() - interval '1 minute'
  ) >= 10 then
    raise exception 'You are sending messages too fast. Please wait a minute.';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_support_message on public.support_messages;
create trigger guard_support_message
  before insert on public.support_messages
  for each row execute procedure public.guard_support_message();

-- 7. The profile email always matches the login email ----------------------------------
create or replace function public.protect_profile_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') = 'authenticated' then
    select coalesce(users.email, '') into new.email from auth.users where users.id = new.id;
    new.email := coalesce(new.email, '');
  end if;
  return new;
end;
$$;
drop trigger if exists protect_profile_email on public.student_profiles;
create trigger protect_profile_email
  before insert or update on public.student_profiles
  for each row execute procedure public.protect_profile_email();

-- 8. Size limits for new data (existing rows are not checked) ---------------------------
do $$
declare
  item record;
begin
  for item in
    select * from (values
      ('notes', 'notes_size_check', 'char_length(content) <= 300000 and char_length(title) <= 300'),
      ('tasks', 'tasks_size_check', 'char_length(title) <= 500 and char_length(coalesce(description, '''')) <= 20000'),
      ('courses', 'courses_size_check', 'char_length(code) <= 60 and char_length(name) <= 300'),
      ('calendar_events', 'calendar_events_size_check', 'char_length(title) <= 500 and char_length(coalesce(description, '''')) <= 20000'),
      ('student_profiles', 'student_profiles_size_check', 'char_length(name) <= 120 and char_length(coalesce(bio, '''')) <= 2000'),
      ('chat_rooms', 'chat_rooms_size_check', 'char_length(name) <= 100 and char_length(coalesce(description, '''')) <= 500'),
      ('audio_study_items', 'audio_size_check', 'char_length(title) <= 300 and char_length(coalesce(script, '''')) <= 100000'),
      ('flashcard_decks', 'flashcard_decks_size_check', 'char_length(title) <= 300 and pg_column_size(cards) < 300000')
    ) as limits(table_name, constraint_name, rule)
  loop
    execute format('alter table public.%I drop constraint if exists %I', item.table_name, item.constraint_name);
    execute format('alter table public.%I add constraint %I check (%s) not valid', item.table_name, item.constraint_name, item.rule);
  end loop;
end
$$;
