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

-- 6. Review this list: every account here can read all student profiles -------
select id, name, email, created_at from public.student_profiles where is_admin;
