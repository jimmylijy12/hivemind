-- How well known / interesting an Idea is (0-100), set by the Ideas pipeline.
-- The app lists Ideas by score first, then newest.
alter table public.ideas add column if not exists score smallint;
create index if not exists ideas_score_idx on public.ideas (score desc nulls last, published_at desc);
