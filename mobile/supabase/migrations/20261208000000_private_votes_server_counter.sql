-- HiveMind: totals without exposing who voted/liked, and a server-side daily counter.
-- Safe to run before the matching app update: it only ADDS functions and stops direct
-- client writes to the daily counter. (Restricting who can read votes/likes is the
-- separate 20261208000100 migration, to run once the updated app is live.)

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Vote and like totals. SECURITY DEFINER so they can count every row while the
--    tables themselves become readable only by their owners.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.vote_counts(p_ids uuid[])
returns table (prediction_id uuid, a bigint, b bigint)
language sql stable security definer set search_path = public as $$
  select r.prediction_id,
         count(*) filter (where r.choice = 'a'),
         count(*) filter (where r.choice = 'b')
  from public.user_responses r
  where r.prediction_id = any(p_ids[1:500])
  group by r.prediction_id;
$$;

create or replace function public.like_counts(p_ids uuid[])
returns table (news_card_id uuid, likes bigint)
language sql stable security definer set search_path = public as $$
  select l.news_card_id, count(*)
  from public.likes l
  where l.news_card_id = any(p_ids[1:500])
  group by l.news_card_id;
$$;

revoke all on function public.vote_counts(uuid[]) from public;
revoke all on function public.like_counts(uuid[]) from public;
grant execute on function public.vote_counts(uuid[]) to anon, authenticated, service_role;
grant execute on function public.like_counts(uuid[]) to anon, authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Daily card counter, counted on the server. The app used to write
--    profiles.daily_card_count itself, so a modified client could reset it and read
--    unlimited cards for free. p_tz_offset_min is the phone's UTC offset in minutes
--    (clamped to ±14h) so "today" matches the user's local day.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.count_card_view(p_tz_offset_min integer default 0)
returns table (daily_card_count integer, last_reset_at timestamptz)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  uid text := auth.jwt() ->> 'sub';
  off interval := make_interval(mins => greatest(-840, least(840, coalesce(p_tz_offset_min, 0))));
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  return query
  update public.profiles p
     set daily_card_count = case
           when p.last_reset_at is not null
                and ((p.last_reset_at + off)::date = (now() + off)::date)
           then p.daily_card_count + 1 else 1 end,
         last_reset_at = case
           when p.last_reset_at is not null
                and ((p.last_reset_at + off)::date = (now() + off)::date)
           then p.last_reset_at else now() end
   where p.user_id = uid
  returning p.daily_card_count, p.last_reset_at;
end;
$$;
revoke all on function public.count_card_view(integer) from public, anon;
grant execute on function public.count_card_view(integer) to authenticated, service_role;

-- Extend the existing profiles guard: clients can no longer change the counter directly
-- (only count_card_view, which runs as the table owner, can).
create or replace function public.protect_subscription_flag()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin', 'service_role') then
    if tg_op = 'INSERT' then
      new.is_subscribed := false;
      new.daily_card_count := 0;
      new.last_reset_at := null;
    else
      new.is_subscribed := old.is_subscribed;
      new.daily_card_count := old.daily_card_count;
      new.last_reset_at := old.last_reset_at;
    end if;
  end if;
  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Comment limits (the app already caps input; this stops oversized rows from a
--    modified client). NOT VALID: existing rows aren't re-checked.
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.comments drop constraint if exists comments_content_length;
alter table public.comments add constraint comments_content_length
  check (char_length(content) between 1 and 1000) not valid;
alter table public.comments drop constraint if exists comments_username_length;
alter table public.comments add constraint comments_username_length
  check (char_length(username) between 1 and 40) not valid;
