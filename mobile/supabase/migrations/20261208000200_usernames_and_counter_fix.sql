-- HiveMind: server-owned usernames (synced from Clerk) + fix for count_card_view.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Fix: profiles.last_reset_at is `timestamp` (no time zone) but count_card_view
--    declared `timestamptz`, which makes RETURN QUERY fail at runtime. Return the
--    column's real type.
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.count_card_view(integer);
create function public.count_card_view(p_tz_offset_min integer default 0)
returns table (daily_card_count integer, last_reset_at timestamp)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  uid text := auth.jwt() ->> 'sub';
  off interval := make_interval(mins => greatest(-840, least(840, coalesce(p_tz_offset_min, 0))));
  now_utc timestamp := (now() at time zone 'utc');
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  return query
  update public.profiles p
     set daily_card_count = case
           when p.last_reset_at is not null and ((p.last_reset_at + off)::date = (now_utc + off)::date)
           then p.daily_card_count + 1 else 1 end,
         last_reset_at = case
           when p.last_reset_at is not null and ((p.last_reset_at + off)::date = (now_utc + off)::date)
           then p.last_reset_at else now_utc end
   where p.user_id = uid
  returning p.daily_card_count, p.last_reset_at;
end;
$$;
revoke all on function public.count_card_view(integer) from public, anon;
grant execute on function public.count_card_view(integer) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Usernames owned by the server. The clerk-webhook Edge Function writes
--    profiles.username from Clerk; clients can't change it.
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.profiles add column if not exists username text;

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
      new.username := null;
    else
      new.is_subscribed := old.is_subscribed;
      new.daily_card_count := old.daily_card_count;
      new.last_reset_at := old.last_reset_at;
      new.username := old.username;
    end if;
  end if;
  return new;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Comments always carry the commenter's real username (from profiles), whatever
--    the app sent. Until a user's username has been synced, the app's value is kept.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.set_comment_username()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  real_name text;
begin
  select p.username into real_name from public.profiles p where p.user_id = new.user_id;
  if real_name is not null and real_name <> '' then
    new.username := real_name;
  end if;
  return new;
end;
$$;

drop trigger if exists set_comment_username on public.comments;
create trigger set_comment_username
  before insert on public.comments
  for each row execute function public.set_comment_username();
