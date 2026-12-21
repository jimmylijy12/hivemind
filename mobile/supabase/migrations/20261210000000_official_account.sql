-- HiveMind: an official team account with a badge, and reserved names.
--
-- profiles.is_official marks the HiveMind team account. Only the server (service role /
-- SQL editor) can set it: the protect trigger below keeps clients from changing it.
-- comments.is_official is copied from the author's profile on insert, whatever the app
-- sent, so the badge can't be faked.
--
-- Names that look like the brand ("HiveMind", "hive_mind", "H1veMind", "official",
-- "admin", …) are reserved for official accounts. That applies however a name arrives:
-- set_username(), the Clerk webhook's default name (first name → username), or a comment
-- posted before the profile has a username.

alter table public.profiles add column if not exists is_official boolean not null default false;
alter table public.comments add column if not exists is_official boolean not null default false;

-- True when a name is reserved for official accounts.
create or replace function public.is_reserved_username(u text)
returns boolean
language sql immutable
as $$
  select n like '%hivemind%' or n like '%hiveteam%'
      or n in ('hive', 'admin', 'administrator', 'official', 'support', 'moderator', 'mod',
               'staff', 'team', 'help', 'system', 'root', 'appstore', 'apple')
  from (
    -- lower-case, drop separators, undo common look-alikes (1→i, 0→o, 3→e, 4→a, 5→s)
    select translate(regexp_replace(lower(coalesce(u, '')), '[^a-z0-9]', '', 'g'), '10345', 'ioeas') as n
  ) s;
$$;

-- Clients can't change the protected columns (adds is_official to the existing guard),
-- and a non-official profile can never hold a reserved name, whoever writes it.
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
      new.username_custom := false;
      new.is_official := false;
    else
      new.is_subscribed := old.is_subscribed;
      new.daily_card_count := old.daily_card_count;
      new.last_reset_at := old.last_reset_at;
      new.username := old.username;
      new.username_custom := old.username_custom;
      new.is_official := old.is_official;
    end if;
  end if;

  if not new.is_official and public.is_reserved_username(new.username) then
    new.username := 'user_' || right(new.user_id, 5);
    new.username_custom := false;
  end if;
  return new;
end;
$$;

-- set_username(): reserved names give a clear error instead of silently falling back.
create or replace function public.set_username(p_username text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  uid text := auth.jwt() ->> 'sub';
  u text := btrim(coalesce(p_username, ''));
  official boolean;
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  if u !~ '^[A-Za-z0-9_.]{3,20}$' then
    raise exception 'Usernames are 3–20 characters: letters, numbers, _ and .' using errcode = '22023';
  end if;
  select coalesce(p.is_official, false) into official from public.profiles p where p.user_id = uid;
  if public.is_reserved_username(u) and not coalesce(official, false) then
    raise exception 'That username is reserved.' using errcode = '23505';
  end if;
  if exists (select 1 from public.profiles where lower(username) = lower(u) and user_id <> uid) then
    raise exception 'That username is taken.' using errcode = '23505';
  end if;

  update public.profiles set username = u, username_custom = true where user_id = uid;
  if not found then
    insert into public.profiles (user_id, username, username_custom) values (uid, u, true);
  end if;
  update public.comments set username = u where user_id = uid and username is distinct from u;
  return u;
end;
$$;
revoke all on function public.set_username(text) from public, anon;
grant execute on function public.set_username(text) to authenticated, service_role;

-- Comments carry the author's real username and official flag, whatever the app sent.
create or replace function public.set_comment_username()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  real_name text;
  official boolean;
begin
  select p.username, coalesce(p.is_official, false) into real_name, official
  from public.profiles p where p.user_id = new.user_id;
  if real_name is not null and real_name <> '' then
    new.username := real_name;
  end if;
  new.is_official := coalesce(official, false);
  if not new.is_official and public.is_reserved_username(new.username) then
    new.username := 'user_' || right(new.user_id, 5);
  end if;
  return new;
end;
$$;
