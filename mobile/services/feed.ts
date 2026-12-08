import { db } from './supabase';
import { voteCounts } from './counts';
import { assembleFeed } from '../lib/feed';
import { Category, FeedCard, NewsCard, Prediction } from '../types';

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Only the newest stories are candidates; once a user has seen all of them the feed
// loops (see loadMoreCards). Previously the limit grew with the user's whole history.
const MAX_CANDIDATES = 300;

export async function fetchAndAssembleFeed(
  token: string | null,
  categories: Category[],
  seenIds: string[],
  batchSize = 30,
  options: { includeSponsored?: boolean } = {}
): Promise<FeedCard[]> {
  const client = db(token);

  const { data: newsData, error: newsError } = await client
    .from('news_cards')
    .select('*')
    .in('category', categories)
    .order('published_at', { ascending: false })
    .limit(Math.min(MAX_CANDIDATES, Math.max(100, batchSize + seenIds.length)));

  if (newsError) throw newsError;

  const seenSet = new Set(seenIds);
  // Newest unseen stories first (the query is already newest-first), shuffled only
  // within the batch for variety. Shuffling all 300 candidates used to bury today's news
  // among months-old stories.
  // Shuffle only among stories from the same day, so a batch that spans a gap in
  // publishing (e.g. today + September) never puts old news above today's.
  const unseen = (newsData ?? []).filter((n: NewsCard) => !seenSet.has(n.id)).slice(0, batchSize);
  const byDay = new Map<string, NewsCard[]>();
  for (const n of unseen) {
    const day = (n.published_at ?? '').slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), n]);
  }
  const news: NewsCard[] = [...byDay.values()].flatMap((group) => shuffle(group));

  if (news.length === 0) return [];

  const newsIds = news.map((n) => n.id);
  const { data: predData, error: predError } = await client
    .from('predictions')
    .select('*')
    .in('news_card_id', newsIds)
    .eq('status', 'live')
    .or(`resolves_at.is.null,resolves_at.gt.${new Date().toISOString()}`);

  if (predError) throw predError;

  const predictions: Prediction[] = predData ?? [];
  const newsMap = new Map(news.map((n) => [n.id, n]));
  const predsWithNews = predictions
    .map((p) => ({ ...p, news_card: newsMap.get(p.news_card_id)! }))
    .filter((p) => p.news_card != null);

  return assembleFeed(news, predsWithNews, Date.now(), options);
}

/** Vote percentages via two head-only count queries: no rows are downloaded, so it stays
 * correct past PostgREST's 1,000-row default cap. If RLS hides other users' votes, the
 * user's own vote is still counted. */
async function voteTotals(
  client: ReturnType<typeof db>,
  predictionId: string,
  ownChoice: 'a' | 'b' | null
): Promise<{ pctA: number; pctB: number; total: number }> {
  const c = (await voteCounts(client, [predictionId])).get(predictionId);
  let countA = c?.a ?? 0;
  let countB = c?.b ?? 0;
  if (ownChoice && countA + countB === 0) {
    if (ownChoice === 'a') countA = 1; else countB = 1;
  }
  const total = countA + countB;
  const pctA = total > 0 ? Math.round((countA / total) * 100) : 50;
  return { pctA, pctB: 100 - pctA, total };
}

export async function getExistingVote(
  token: string | null,
  userId: string,
  predictionId: string
): Promise<{ choice: 'a' | 'b' | null; pctA: number; pctB: number; total: number }> {
  if (!userId) return { choice: null, pctA: 50, pctB: 50, total: 0 };
  const client = db(token);
  const { data: existing } = await client
    .from('user_responses')
    .select('choice')
    .eq('prediction_id', predictionId)
    .eq('user_id', userId)
    .maybeSingle();
  if (!existing) return { choice: null, pctA: 50, pctB: 50, total: 0 };
  const choice = existing.choice as 'a' | 'b';
  return { choice, ...(await voteTotals(client, predictionId, choice)) };
}

export async function recordChoiceAndGetResults(
  token: string | null,
  userId: string,
  predictionId: string,
  choice: 'a' | 'b'
): Promise<{ pctA: number; pctB: number; total: number; effectiveChoice: 'a' | 'b' }> {
  if (!userId) return { pctA: 50, pctB: 50, total: 0, effectiveChoice: choice };
  const client = db(token);

  // Insert-or-ignore: a double tap or a second device can no longer throw a
  // unique-constraint error. Votes are final, so an existing vote is kept.
  const { error: insertError } = await client
    .from('user_responses')
    .upsert(
      { user_id: userId, prediction_id: predictionId, choice },
      { onConflict: 'user_id,prediction_id', ignoreDuplicates: true }
    );
  if (insertError) throw new Error(insertError.message);

  const { data: existing } = await client
    .from('user_responses')
    .select('choice')
    .eq('prediction_id', predictionId)
    .eq('user_id', userId)
    .maybeSingle();
  const effectiveChoice: 'a' | 'b' = (existing?.choice as 'a' | 'b') ?? choice;
  return { ...(await voteTotals(client, predictionId, effectiveChoice)), effectiveChoice };
}
