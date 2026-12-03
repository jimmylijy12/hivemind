import { db } from './supabase';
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

export async function fetchAndAssembleFeed(
  token: string | null,
  categories: Category[],
  seenIds: string[],
  batchSize = 30
): Promise<FeedCard[]> {
  const client = db(token);

  const { data: newsData, error: newsError } = await client
    .from('news_cards')
    .select('*')
    .in('category', categories)
    .order('published_at', { ascending: false })
    .limit(Math.max(100, batchSize + seenIds.length));

  if (newsError) throw newsError;

  const seenSet = new Set(seenIds);
  const news: NewsCard[] = shuffle(
    (newsData ?? []).filter((n: NewsCard) => !seenSet.has(n.id))
  ).slice(0, batchSize);

  if (news.length === 0) return [];

  const newsIds = news.map((n) => n.id);
  const { data: predData, error: predError } = await client
    .from('predictions')
    .select('*')
    .in('news_card_id', newsIds)
    .eq('status', 'live');

  if (predError) throw predError;

  const predictions: Prediction[] = predData ?? [];
  const newsMap = new Map(news.map((n) => [n.id, n]));
  const predsWithNews = predictions
    .map((p) => ({ ...p, news_card: newsMap.get(p.news_card_id)! }))
    .filter((p) => p.news_card != null);

  return assembleFeed(news, predsWithNews, Date.now());
}

export async function getExistingVote(
  token: string | null,
  userId: string,
  predictionId: string
): Promise<{ choice: 'a' | 'b' | null; pctA: number; pctB: number }> {
  if (!userId) return { choice: null, pctA: 50, pctB: 50 };

  const client = db(token);

  const { data: existing } = await client
    .from('user_responses')
    .select('choice')
    .eq('prediction_id', predictionId)
    .eq('user_id', userId)
    .single();

  if (!existing) return { choice: null, pctA: 50, pctB: 50 };

  const { data: allResponses } = await client
    .from('user_responses')
    .select('user_id, choice')
    .eq('prediction_id', predictionId);

  const fetched = allResponses ?? [];
  const userAlreadyIn = fetched.some((r: any) => r.user_id === userId);
  const votes = userAlreadyIn
    ? fetched
    : [...fetched, { user_id: userId, choice: existing.choice }];

  const total = votes.length;
  const countA = votes.filter((r: any) => r.choice === 'a').length;
  const pctA = total > 0 ? Math.round((countA / total) * 100) : 50;
  const pctB = 100 - pctA;

  return { choice: existing.choice as 'a' | 'b', pctA, pctB };
}

export async function recordChoiceAndGetResults(
  token: string | null,
  userId: string,
  predictionId: string,
  choice: 'a' | 'b'
): Promise<{ pctA: number; pctB: number; effectiveChoice: 'a' | 'b' }> {
  if (!userId) return { pctA: 50, pctB: 50, effectiveChoice: choice };

  const client = db(token);

  const { data: existing } = await client
    .from('user_responses')
    .select('choice')
    .eq('prediction_id', predictionId)
    .eq('user_id', userId)
    .single();

  const effectiveChoice: 'a' | 'b' = existing?.choice ?? choice;

  if (!existing) {
    const { error: insertError } = await client.from('user_responses').insert({
      user_id: userId,
      prediction_id: predictionId,
      choice,
    });
    if (insertError) throw new Error(insertError.message);
  }

  const { data: allResponses } = await client
    .from('user_responses')
    .select('user_id, choice')
    .eq('prediction_id', predictionId);

  // Always include the user's vote — guards against RLS returning a subset
  const fetched = allResponses ?? [];
  const userAlreadyIn = fetched.some((r: any) => r.user_id === userId);
  const votes = userAlreadyIn
    ? fetched
    : [...fetched, { user_id: userId, choice: effectiveChoice }];

  const total = votes.length;
  const countA = votes.filter((r: any) => r.choice === 'a').length;
  const pctA = total > 0 ? Math.round((countA / total) * 100) : 50;
  const pctB = 100 - pctA;

  return { pctA, pctB, effectiveChoice };
}
