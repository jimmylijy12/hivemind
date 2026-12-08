-- HiveMind: security hardening + indexes (2026-12-07)
-- Review, then run in the Supabase SQL editor or with `supabase db push`.
-- Every statement is idempotent, so it is safe to run more than once.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Only the server may grant Premium.
--    The app used to write profiles.is_subscribed with the user's own JWT, which means
--    any user could set it to true with a single API call. The app no longer writes it;
--    this trigger makes sure nobody else can either. The RevenueCat webhook uses the
--    service-role key, so it is unaffected.
-- ─────────────────────────────────────────────────────────────────────────────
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
    else
      new.is_subscribed := old.is_subscribed;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_subscription_flag on public.profiles;
create trigger protect_subscription_flag
  before insert or update on public.profiles
  for each row execute function public.protect_subscription_flag();

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Indexes for the queries the app runs on every feed load.
-- ─────────────────────────────────────────────────────────────────────────────
create index if not exists news_cards_category_published_idx
  on public.news_cards (category, published_at desc);
create index if not exists news_cards_published_idx
  on public.news_cards (published_at desc);
create index if not exists predictions_news_card_status_idx
  on public.predictions (news_card_id, status);
create index if not exists user_responses_prediction_choice_idx
  on public.user_responses (prediction_id, choice);
create index if not exists likes_news_card_idx
  on public.likes (news_card_id);
create index if not exists comments_news_card_created_idx
  on public.comments (news_card_id, created_at desc);
create index if not exists card_history_user_seen_idx
  on public.card_history (user_id, seen_at desc);
create index if not exists bookmarks_user_saved_idx
  on public.bookmarks (user_id, saved_at desc);
create index if not exists feedback_type_idx
  on public.feedback (type);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Streak freezes. Earned every 7 days of streak (max 2); one is spent per missed day.
--    The app works without this column (freezes stay off until it exists).
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists streak_freezes integer not null default 0
  check (streak_freezes between 0 and 2);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. "Ask about this story". Written by the ask-story Edge Function (service role); used
--    for the daily question limit. Users can read their own.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.story_questions (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,
  news_card_id uuid not null references public.news_cards(id) on delete cascade,
  question     text not null,
  answer       text,
  created_at   timestamptz not null default now()
);
create index if not exists story_questions_user_created_idx
  on public.story_questions (user_id, created_at desc);
alter table public.story_questions enable row level security;
drop policy if exists "story_questions own" on public.story_questions;
create policy "story_questions own" on public.story_questions
  for select using (user_id = (auth.jwt() ->> 'sub'));
