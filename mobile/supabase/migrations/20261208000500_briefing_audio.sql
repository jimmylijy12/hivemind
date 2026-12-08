-- HiveMind: AI-narrated "Today in 5" (story-audio Edge Function, OpenAI gpt-4o-mini-tts).
--
-- Each story is narrated once per voice/style and cached in the public `briefing-audio`
-- bucket, so every later listener streams the same file at no cost. Only the function
-- (service role) writes; the app just plays the public URLs (news text, no user data).
--
-- audio_generations logs every paid narration so the function can cap how many new
-- narrations one account can trigger per day (cached plays aren't counted).

insert into storage.buckets (id, name, public)
values ('briefing-audio', 'briefing-audio', true)
on conflict (id) do nothing;

create table if not exists public.audio_generations (
  id bigserial primary key,
  user_id text not null,
  news_card_id uuid,
  voice text not null,
  chars integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists audio_generations_user_time_idx on public.audio_generations (user_id, created_at desc);

-- Service role only: RLS on with no policies.
alter table public.audio_generations enable row level security;
