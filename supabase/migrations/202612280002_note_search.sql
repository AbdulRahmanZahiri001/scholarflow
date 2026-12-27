-- Lets the AI assistant find a student's own notes about a question.
-- Run after the earlier migrations. Safe to run more than once.
create or replace function public.search_my_notes(p_words text[], p_limit integer default 3)
returns table (id uuid, title text, course_code text, content text)
language sql
stable
security invoker
set search_path = public
as $$
  with words as (
    select distinct lower(word) as word
    from unnest(p_words[1:12]) as word
    where word ~ '^[[:alnum:]]{3,40}$'
  ), recent as (
    select notes.id, notes.title, notes.course_code, notes.updated_at,
      left(notes.content, 300000) as content,
      lower(notes.title || ' ' || coalesce(notes.course_code, '')) as heading
    from public.notes
    where notes.author_id = (select auth.uid())
    order by notes.updated_at desc
    limit 200
  ), scored as (
    select recent.id, recent.title, recent.course_code, recent.content, recent.updated_at, (
      select coalesce(sum(
        case when strpos(recent.heading, words.word) > 0 then 3 else 0 end
        + case when strpos(body.text, words.word) > 0 then 1 else 0 end
      ), 0)
      from words
    ) as score
    from recent
    -- offset 0 keeps the lower case text from being built again for every word
    cross join lateral (select lower(recent.content) as text offset 0) as body
  )
  select scored.id, scored.title, scored.course_code, scored.content
  from scored
  where scored.score > 0
  order by scored.score desc, scored.updated_at desc
  limit least(greatest(p_limit, 1), 5);
$$;
revoke all on function public.search_my_notes(text[], integer) from public, anon;
grant execute on function public.search_my_notes(text[], integer) to authenticated;
