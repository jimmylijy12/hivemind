-- HiveMind: make individual votes and likes private.
-- RUN ONLY AFTER the app version that uses vote_counts()/like_counts() is live: older
-- builds read everyone's votes to work out percentages and would show wrong numbers.
-- Totals stay public through those functions; only "who voted/liked what" is hidden.

drop policy if exists "Anyone can read responses" on public.user_responses;
drop policy if exists "Users can read own responses" on public.user_responses;
create policy "Users can read own responses" on public.user_responses
  for select using (((select auth.jwt()) ->> 'sub') = user_id);

drop policy if exists "Anyone can read likes" on public.likes;
drop policy if exists "Users can read own likes" on public.likes;
create policy "Users can read own likes" on public.likes
  for select using (((select auth.jwt()) ->> 'sub') = user_id);
