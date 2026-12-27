-- Likes on Ideas (2026-12-27).
--
-- Own table (likes is keyed on news_card_id). Rows are owner-only; totals come from a
-- SECURITY DEFINER function, like like_counts(), so who liked what stays private.

-- ---- Likes -------------------------------------------------------------------------
create table if not exists public.idea_likes (
  user_id    text        not null,
  idea_id    uuid        not null references public.ideas(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, idea_id)
);
create index if not exists idea_likes_idea_idx on public.idea_likes (idea_id);

alter table public.idea_likes enable row level security;

drop policy if exists "Users read their own idea likes" on public.idea_likes;
create policy "Users read their own idea likes" on public.idea_likes
  for select using ((select auth.jwt()) ->> 'sub' = user_id);

drop policy if exists "Users add their own idea likes" on public.idea_likes;
create policy "Users add their own idea likes" on public.idea_likes
  for insert with check ((select auth.jwt()) ->> 'sub' = user_id);

drop policy if exists "Users remove their own idea likes" on public.idea_likes;
create policy "Users remove their own idea likes" on public.idea_likes
  for delete using ((select auth.jwt()) ->> 'sub' = user_id);

grant select, insert, delete on public.idea_likes to authenticated;

-- Totals only (no user ids), for any list of Ideas.
create or replace function public.idea_like_counts(p_ids uuid[])
returns table (idea_id uuid, likes bigint)
language sql
stable
security definer
set search_path = public
as $$
  select l.idea_id, count(*)::bigint
  from public.idea_likes l
  where l.idea_id = any(p_ids)
  group by l.idea_id
$$;
revoke all on function public.idea_like_counts(uuid[]) from public;
grant execute on function public.idea_like_counts(uuid[]) to anon, authenticated, service_role;
