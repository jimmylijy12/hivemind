-- count_card_view in the plainest PL/pgSQL form (UPDATE ... RETURNING INTO + RETURN NEXT),
-- so it can't trip over RETURN QUERY / type-matching rules at runtime.
drop function if exists public.count_card_view(integer);
create function public.count_card_view(p_tz_offset_min integer default 0)
returns table (daily_card_count integer, last_reset_at timestamp)
language plpgsql security definer set search_path = public as $$
declare
  uid text := auth.jwt() ->> 'sub';
  off interval := make_interval(mins => greatest(-840, least(840, coalesce(p_tz_offset_min, 0))));
  now_utc timestamp := (now() at time zone 'utc');
  v_count integer;
  v_reset timestamp;
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  update public.profiles as p
     set daily_card_count = case
           when p.last_reset_at is not null and ((p.last_reset_at + off)::date = (now_utc + off)::date)
           then p.daily_card_count + 1 else 1 end,
         last_reset_at = case
           when p.last_reset_at is not null and ((p.last_reset_at + off)::date = (now_utc + off)::date)
           then p.last_reset_at else now_utc end
   where p.user_id = uid
  returning p.daily_card_count, p.last_reset_at into v_count, v_reset;
  if v_count is null then
    return;
  end if;
  daily_card_count := v_count;
  last_reset_at := v_reset;
  return next;
end;
$$;
revoke all on function public.count_card_view(integer) from public, anon;
grant execute on function public.count_card_view(integer) to authenticated, service_role;
