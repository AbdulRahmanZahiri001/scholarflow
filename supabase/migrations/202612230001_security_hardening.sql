-- ScholarFlow security and storage fixes.
-- Run after the earlier migrations. Safe to run more than once.

-- 1. Protected profile fields -------------------------------------------------
-- Students own their profile row, so without this they could set is_admin
-- themselves. The SQL Editor and the service role can still change these fields.
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.is_admin := false;
    new.subscription_plan := 'free';
    new.subscription_status := null;
    new.subscription_current_period_end := null;
    new.subscription_cancel_at_period_end := false;
    new.stripe_customer_id := null;
    new.stripe_subscription_id := null;
  elsif new.is_admin is distinct from old.is_admin then
    raise exception 'Administrator access can only be changed by the project owner'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_fields on public.student_profiles;
create trigger protect_profile_fields
  before insert or update on public.student_profiles
  for each row execute procedure public.protect_profile_fields();

-- 2. Students cannot mark their own notes as verified -------------------------
create or replace function public.protect_note_verification()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    new.is_verified := case when tg_op = 'INSERT' then false else old.is_verified end;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_note_verification on public.notes;
create trigger protect_note_verification
  before insert or update on public.notes
  for each row execute procedure public.protect_note_verification();

-- 3. Community rules ----------------------------------------------------------
drop policy if exists "Authenticated create rooms" on public.chat_rooms;
create policy "Authenticated create rooms" on public.chat_rooms
  for insert with check (
    auth.uid() is not null and (created_by is null or created_by = auth.uid())
  );

drop policy if exists "Own membership write" on public.room_members;
create policy "Own membership write" on public.room_members
  for insert with check (
    student_id = auth.uid()
    and (
      role = 'member'
      or exists (
        select 1 from public.chat_rooms
        where chat_rooms.id = room_members.room_id and chat_rooms.created_by = auth.uid()
      )
    )
  );

drop policy if exists "Member update" on public.room_members;
create policy "Member update" on public.room_members
  for update
  using (
    student_id = auth.uid()
    or exists (
      select 1 from public.chat_rooms
      where chat_rooms.id = room_members.room_id and chat_rooms.created_by = auth.uid()
    )
  )
  with check (
    (student_id = auth.uid() and role = 'member')
    or exists (
      select 1 from public.chat_rooms
      where chat_rooms.id = room_members.room_id and chat_rooms.created_by = auth.uid()
    )
  );

-- Only members of a room can post in it, and only as themselves.
drop policy if exists "Own messages write" on public.chat_messages;
drop policy if exists "Authenticated post messages" on public.chat_messages;
create policy "Authenticated post messages" on public.chat_messages
  for insert with check (
    auth.uid() = sender_id
    and exists (
      select 1 from public.room_members
      where room_members.room_id = chat_messages.room_id
        and room_members.student_id = auth.uid()
    )
  );

-- 4. File storage -------------------------------------------------------------
-- Replacing a profile photo needs read access to the old one.
drop policy if exists "Own avatar files read" on storage.objects;
create policy "Own avatar files read" on storage.objects
  for select using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Chat files go in <room>/<student>/<file>, only in the student's own folder.
drop policy if exists "Authenticated upload chat files" on storage.objects;
create policy "Authenticated upload chat files" on storage.objects
  for insert with check (
    bucket_id = 'chat-attachments'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

-- 5. Account deletion ---------------------------------------------------------
-- Supabase no longer allows deleting files with SQL, which made this function
-- fail. The app now removes the files first through the Storage API.
create or replace function public.delete_current_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to delete your account' using errcode = '42501';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_current_account() from public, anon;
grant execute on function public.delete_current_account() to authenticated;

-- 6. Task scores and flashcards are saved to the account ----------------------
alter table public.tasks add column if not exists score numeric(5, 2);
alter table public.tasks drop constraint if exists tasks_score_check;
alter table public.tasks add constraint tasks_score_check check (score between 0 and 100);

create table if not exists public.flashcard_decks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  title text not null,
  cards jsonb not null check (jsonb_typeof(cards) = 'array'),
  created_at timestamptz not null default now()
);
create index if not exists idx_flashcard_decks_student on public.flashcard_decks(student_id, created_at desc);
alter table public.flashcard_decks enable row level security;
revoke all on public.flashcard_decks from anon;
grant select, insert, delete on public.flashcard_decks to authenticated;
drop policy if exists "Own flashcards only" on public.flashcard_decks;
create policy "Own flashcards only" on public.flashcard_decks
  for all
  using (auth.uid() = student_id)
  with check (auth.uid() = student_id);

-- 7. Importing a syllabus again keeps finished work ----------------------------
create or replace function public.save_syllabus_import(
  p_course_id uuid,
  p_file_name text,
  p_file_url text,
  p_file_size integer,
  p_extracted_data jsonb,
  p_categories jsonb,
  p_tasks jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  syllabus_id uuid;
begin
  if not exists (
    select 1 from public.courses
    where id = p_course_id and student_id = auth.uid()
  ) then
    raise exception 'Course not found or not owned by current user';
  end if;

  insert into public.syllabi (
    course_id,
    file_name,
    file_url,
    file_size,
    parse_status,
    extracted_data,
    parsed_at
  ) values (
    p_course_id,
    p_file_name,
    p_file_url,
    p_file_size,
    'completed',
    p_extracted_data,
    now()
  ) returning id into syllabus_id;

  update public.courses
  set instructor = coalesce(nullif(p_extracted_data ->> 'instructor', ''), instructor)
  where id = p_course_id;

  if jsonb_array_length(coalesce(p_categories, '[]'::jsonb)) > 0 then
    delete from public.grade_categories category
    where category.course_id = p_course_id
      and not exists (
        select 1
        from jsonb_to_recordset(p_categories) as incoming(name text, weight numeric)
        where lower(incoming.name) = lower(category.name)
      );

    update public.grade_categories category
    set weight = incoming.weight
    from jsonb_to_recordset(p_categories) as incoming(name text, weight numeric)
    where category.course_id = p_course_id
      and lower(category.name) = lower(incoming.name);

    insert into public.grade_categories (course_id, name, weight)
    select p_course_id, incoming.name, incoming.weight
    from jsonb_to_recordset(p_categories) as incoming(name text, weight numeric)
    where not exists (
      select 1 from public.grade_categories category
      where category.course_id = p_course_id
        and lower(category.name) = lower(incoming.name)
    );
  end if;

  -- Finished and graded work stays when a syllabus is imported again.
  delete from public.tasks
  where course_id = p_course_id
    and tags @> array['syllabus-import']::text[]
    and status <> 'completed'
    and score is null;

  insert into public.tasks (
    id,
    student_id,
    course_id,
    title,
    description,
    type,
    status,
    priority,
    due_date,
    estimated_hours,
    tags
  )
  select
    incoming.id,
    auth.uid(),
    p_course_id,
    incoming.title,
    incoming.description,
    incoming.type,
    incoming.status,
    incoming.priority,
    incoming.due_date,
    incoming.estimated_hours,
    coalesce(incoming.tags, array['syllabus-import']::text[])
  from jsonb_to_recordset(coalesce(p_tasks, '[]'::jsonb)) as incoming(
    id uuid,
    title text,
    description text,
    type text,
    status text,
    priority text,
    due_date timestamptz,
    estimated_hours numeric,
    tags text[]
  )
  where not exists (
    select 1 from public.tasks kept
    where kept.course_id = p_course_id
      and lower(kept.title) = lower(incoming.title)
      and kept.due_date is not distinct from incoming.due_date
  );

  return syllabus_id;
end;
$$;

revoke all on function public.save_syllabus_import(uuid, text, text, integer, jsonb, jsonb, jsonb) from public;
grant execute on function public.save_syllabus_import(uuid, text, text, integer, jsonb, jsonb, jsonb) to authenticated;

-- 8. Support chat: one private conversation per student --------------------------
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  from_admin boolean not null default false,
  content text not null check (char_length(btrim(content)) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists idx_support_messages_student on public.support_messages(student_id, created_at desc);
alter table public.support_messages enable row level security;

-- Messages cannot be edited, deleted or backdated; only read_at may change.
revoke all on public.support_messages from anon, authenticated;
grant select on public.support_messages to authenticated;
grant insert (student_id, from_admin, content) on public.support_messages to authenticated;
grant update (read_at) on public.support_messages to authenticated;

drop policy if exists "Read own support chat" on public.support_messages;
create policy "Read own support chat" on public.support_messages
  for select using (student_id = auth.uid() or public.is_current_user_admin());

drop policy if exists "Write to support" on public.support_messages;
create policy "Write to support" on public.support_messages
  for insert with check (
    (student_id = auth.uid() and not from_admin)
    or (from_admin and public.is_current_user_admin())
  );

drop policy if exists "Mark support replies read" on public.support_messages;
create policy "Mark support replies read" on public.support_messages
  for update
  using ((student_id = auth.uid() and from_admin) or (not from_admin and public.is_current_user_admin()))
  with check ((student_id = auth.uid() and from_admin) or (not from_admin and public.is_current_user_admin()));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'support_messages'
  ) then
    alter publication supabase_realtime add table public.support_messages;
  end if;
end
$$;

-- 9. Review this list: every account here can read all student profiles -------
select id, name, email, created_at from public.student_profiles where is_admin;
