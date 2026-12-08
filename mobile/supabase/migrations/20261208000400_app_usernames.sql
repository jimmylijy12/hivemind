-- HiveMind: users pick their own username in the app (Clerk's username setting would
-- force every new user, including Google/Apple sign-ups, to choose one at sign-up).
--
-- profiles.username stays server-owned: the app can't write it directly (protect trigger);
-- it calls set_username(), which validates the name, checks it isn't taken (any case),
-- and renames the user's existing comments. username_custom marks a name the user chose,
-- so the Clerk webhook's default (first name → user_xxxxx) never overwrites it.

alter table public.profiles add column if not exists username_custom boolean not null default false;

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
    else
      new.is_subscribed := old.is_subscribed;
      new.daily_card_count := old.daily_card_count;
      new.last_reset_at := old.last_reset_at;
      new.username := old.username;
      new.username_custom := old.username_custom;
    end if;
  end if;
  return new;
end;
$$;

create index if not exists profiles_username_lower_idx on public.profiles (lower(username));

create or replace function public.set_username(p_username text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  uid text := auth.jwt() ->> 'sub';
  u text := btrim(coalesce(p_username, ''));
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  if u !~ '^[A-Za-z0-9_.]{3,20}$' then
    raise exception 'Usernames are 3–20 characters: letters, numbers, _ and .' using errcode = '22023';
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
