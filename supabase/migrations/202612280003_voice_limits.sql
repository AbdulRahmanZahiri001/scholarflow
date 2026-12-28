-- ScholarFlow AI voices for the podcast: a limit per student, because every
-- spoken piece is paid for by the character.
-- Run after the earlier migrations. Safe to run more than once.

create table if not exists public.voice_usage (
  student_id uuid primary key references auth.users(id) on delete cascade,
  day date not null default current_date,
  day_chars integer not null default 0,
  minute timestamptz not null default date_trunc('minute', now()),
  minute_count integer not null default 0
);
alter table public.voice_usage enable row level security;
revoke all on public.voice_usage from anon, authenticated;

-- Counts one spoken piece of p_chars characters. Returns 'ok', 'minute' or 'day'.
create or replace function public.use_voice_request(p_chars integer)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  per_minute constant integer := 40;
  chars_per_day constant integer := 30000;
  usage public.voice_usage;
begin
  if auth.uid() is null then
    raise exception 'Sign in to use AI voices' using errcode = '42501';
  end if;
  if p_chars is null or p_chars < 1 or p_chars > 200 then
    raise exception 'A spoken piece is 1 to 200 characters' using errcode = '22023';
  end if;

  insert into public.voice_usage as current_usage (student_id, day_chars, minute_count)
  values (auth.uid(), p_chars, 1)
  on conflict (student_id) do update set
    day_chars = case when current_usage.day = current_date then current_usage.day_chars + p_chars else p_chars end,
    day = current_date,
    minute_count = case when current_usage.minute = date_trunc('minute', now()) then current_usage.minute_count + 1 else 1 end,
    minute = date_trunc('minute', now())
  returning * into usage;

  if usage.day_chars > chars_per_day then return 'day'; end if;
  if usage.minute_count > per_minute then return 'minute'; end if;
  return 'ok';
end;
$$;
revoke all on function public.use_voice_request(integer) from public, anon;
grant execute on function public.use_voice_request(integer) to authenticated;
