import { db } from './supabase';
import { ALL_CATEGORIES } from '../constants/categories';
import { voteCounts as fetchVoteCounts } from './counts';

const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

export interface LivePrediction {
  id: string;
  question: string;
  type: string;
  option_a: string;
  option_b: string;
  news_card_id: string;
  news_card_category: string;
  news_card_headline: string;
  news_card_published_at: string;
  news_card_source: string;
  pctA: number;
  pctB: number;
  totalVotes: number;
  resolves_at: string | null;
  /** The signed-in user's vote, or null. */
  myChoice: 'a' | 'b' | null;
}

export async function getLivePredictions(
  token: string | null,
  category: string | null,
  userId?: string | null
): Promise<LivePrediction[]> {
  const client = db(token);
  const since = new Date(Date.now() - FIVE_DAYS_MS).toISOString();

  // Fetch recent news cards (optionally filtered by category)
  let newsQuery = client
    .from('news_cards')
    .select('id, category, headline, published_at, source_name')
    .gte('published_at', since)
    .order('published_at', { ascending: false })
    .limit(200);

  newsQuery = category ? newsQuery.eq('category', category) : newsQuery.in('category', ALL_CATEGORIES);

  const { data: newsCards } = await newsQuery;
  if (!newsCards || newsCards.length === 0) return [];

  const newsMap = new Map(newsCards.map((n: any) => [n.id, n]));
  const newsIds = newsCards.map((n: any) => n.id);

  // Fetch live predictions linked to those cards
  const { data: preds } = await client
    .from('predictions')
    .select('id, news_card_id, type, question, option_a, option_b, resolves_at')
    .in('news_card_id', newsIds)
    .eq('status', 'live')
    .or(`resolves_at.is.null,resolves_at.gt.${new Date().toISOString()}`)
    .limit(100);

  if (!preds || preds.length === 0) return [];

  // Fetch all votes for these predictions in one query
  const predIds = preds.map((p: any) => p.id);
  // Totals come from vote_counts() (numbers only); the user's own votes from their rows.
  const [voteCounts, own] = await Promise.all([
    fetchVoteCounts(client, predIds),
    userId
      ? client.from('user_responses').select('prediction_id, choice').eq('user_id', userId).in('prediction_id', predIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);
  const mine = new Map<string, 'a' | 'b'>();
  (own.data ?? []).forEach((r: any) => mine.set(r.prediction_id, r.choice));

  return preds
    .map((p: any) => {
      const c = voteCounts.get(p.id) ?? { a: 0, b: 0 };
      const total = c.a + c.b;
      const pctA = total > 0 ? Math.round((c.a / total) * 100) : 50;
      const nc = newsMap.get(p.news_card_id);
      return {
        id: p.id,
        question: p.question,
        type: p.type,
        option_a: p.option_a,
        option_b: p.option_b,
        news_card_id: p.news_card_id,
        news_card_category: nc?.category ?? '',
        news_card_headline: nc?.headline ?? '',
        news_card_published_at: nc?.published_at ?? '',
        news_card_source: nc?.source_name ?? '',
        pctA,
        pctB: 100 - pctA,
        totalVotes: total,
        resolves_at: p.resolves_at ?? null,
        myChoice: mine.get(p.id) ?? null,
      };
    })
    .sort((a, b) => b.totalVotes - a.totalVotes);
}
