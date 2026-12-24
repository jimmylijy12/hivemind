-- Ideas: short original pieces on tech history, how things work, company stories,
-- big ideas and people. Written by the pipeline (ideas.py) with the service role;
-- read-only for the app. Saves are per user.

create table if not exists public.ideas (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  kind text not null check (kind in ('history', 'how', 'company', 'idea', 'people')),
  topic text not null default 'tech' check (topic in ('ai', 'tech')),
  read_minutes int not null default 2,
  cards jsonb not null,                    -- [{ "heading": text, "body": text }]
  why_today text,
  sources jsonb not null default '[]',     -- [{ "title": text, "url": text }]
  keywords text[] not null default '{}',   -- used to link news stories to ideas
  status text not null default 'draft' check (status in ('draft', 'published', 'rejected')),
  check_notes text,                        -- fact-check result, for review
  created_at timestamptz not null default now(),
  published_at timestamptz
);

create index if not exists ideas_published_idx on public.ideas (status, published_at desc);

alter table public.ideas enable row level security;

drop policy if exists "Anyone can read published ideas" on public.ideas;
create policy "Anyone can read published ideas" on public.ideas
  for select using (status = 'published');

create table if not exists public.idea_saves (
  user_id text not null,
  idea_id uuid not null references public.ideas (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, idea_id)
);

alter table public.idea_saves enable row level security;

drop policy if exists "Users read their own idea saves" on public.idea_saves;
create policy "Users read their own idea saves" on public.idea_saves
  for select using ((select auth.jwt()) ->> 'sub' = user_id);

drop policy if exists "Users add their own idea saves" on public.idea_saves;
create policy "Users add their own idea saves" on public.idea_saves
  for insert with check ((select auth.jwt()) ->> 'sub' = user_id);

drop policy if exists "Users remove their own idea saves" on public.idea_saves;
create policy "Users remove their own idea saves" on public.idea_saves
  for delete using ((select auth.jwt()) ->> 'sub' = user_id);

grant select on public.ideas to anon, authenticated;
grant select, insert, delete on public.idea_saves to authenticated;
