import { ALL_CATEGORIES } from '../constants/categories';
import { db } from './supabase';
import { likeCounts, voteCounts } from './counts';
import { assembleFeed } from '../lib/feed';
import { Category, FeedCard, NewsCard, Prediction } from '../types';

async function withPredictions(
  client: ReturnType<typeof db>,
  news: NewsCard[],
  includeSponsored = false
): Promise<FeedCard[]> {
  if (news.length === 0) return [];
  const newsIds = news.map((n) => n.id);
  const { data: predData } = await client
    .from('predictions')
    .select('*')
    .in('news_card_id', newsIds)
    .eq('status', 'live')
    .or(`resolves_at.is.null,resolves_at.gt.${new Date().toISOString()}`);
  const predictions: Prediction[] = predData ?? [];
  const newsMap = new Map(news.map((n) => [n.id, n]));
  const predsWithNews = predictions
    .map((p: any) => ({ ...p, news_card: newsMap.get(p.news_card_id)! }))
    .filter((p) => p.news_card != null);
  return assembleFeed(news, predsWithNews, Date.now(), { includeSponsored });
}

/**
 * Build a safe, double-quoted PostgREST `ilike` value for use inside `.or()`.
 * User text is otherwise interpreted as filter syntax: a comma or parenthesis breaks the
 * query, and `%` / `_` act as wildcards. (The old code doubled apostrophes SQL-style, which
 * PostgREST doesn't need, so "Trump's" searched for "Trump''s" and found nothing.)
 */
function ilikePattern(text: string): string {
  // 1. LIKE level: make \ % _ literal.
  const like = `%${text.replace(/[\\%_]/g, (m) => '\\' + m)}%`;
  // 2. PostgREST level: inside a double-quoted value, \ and " must be backslash-escaped.
  return `"${like.replace(/[\\"]/g, (m) => '\\' + m)}"`;
}

/** Words worth searching for (2+ characters), at most 6. */
function searchTerms(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2)
    .slice(0, 6);
}

/**
 * Every word must appear in the headline or the body, in any order ("bitcoin etf" finds
 * "ETF inflows lift Bitcoin"; it used to need the exact phrase). Results are ranked:
 * headline matches first, then newest.
 */
export async function searchNewsCards(
  token: string | null,
  query: string
): Promise<FeedCard[]> {
  const terms = searchTerms(query.slice(0, 100));
  if (terms.length === 0) return [];
  const client = db(token);
  let q = client.from('news_cards').select('*').in('category', ALL_CATEGORIES);
  for (const t of terms) {
    const pattern = ilikePattern(t);
    q = q.or(`headline.ilike.${pattern},body.ilike.${pattern}`); // successive .or() calls are ANDed
  }
  const { data } = await q.order('published_at', { ascending: false }).limit(80);
  const news = ((data ?? []) as NewsCard[])
    .map((n) => {
      const h = n.headline.toLowerCase();
      const inHeadline = terms.filter((t) => h.includes(t)).length;
      return { n, score: inHeadline * 10 - (Date.now() - new Date(n.published_at).getTime()) / 864e5 };
    })
    .sort((x, y) => y.score - x.score)
    .map((x) => x.n)
    // Older pipeline runs saved some stories twice; show each headline once.
    .filter((n, i, all) => all.findIndex((m) => m.headline === n.headline) === i)
    .slice(0, 50);
  return withPredictions(client, news);
}

const TRENDING_WINDOW_HOURS = 72;

/**
 * Trending = most engagement (likes, comments x2, votes) in the last 72 hours, decayed by
 * age (Hacker News-style) so a fresh story with some activity beats an old one with a bit
 * more. With no engagement yet it falls back to newest first. (It used to be "latest
 * stories from five hard-coded outlets", which wasn't trending at all.)
 */
async function rankTrending(client: ReturnType<typeof db>, limit: number): Promise<NewsCard[]> {
  const since = new Date(Date.now() - TRENDING_WINDOW_HOURS * 3600e3).toISOString();
  const { data } = await client
    .from('news_cards')
    .select('*')
    .gte('published_at', since)
    .in('category', ALL_CATEGORIES)
    .order('published_at', { ascending: false })
    .limit(200);
  const news = (data ?? []) as NewsCard[];
  if (news.length === 0) return [];
  const ids = news.map((n) => n.id);

  const [likes, comments, preds] = await Promise.all([
    likeCounts(client, ids),
    client.from('comments').select('news_card_id').in('news_card_id', ids),
    client.from('predictions').select('id, news_card_id').in('news_card_id', ids),
  ]);
  const score = new Map<string, number>();
  const bump = (id: string, by: number) => score.set(id, (score.get(id) ?? 0) + by);
  likes.forEach((n, id) => bump(id, n));
  (comments.data ?? []).forEach((r: any) => bump(r.news_card_id, 2));

  const predToCard = new Map<string, string>((preds.data ?? []).map((p: any) => [p.id, p.news_card_id]));
  if (predToCard.size > 0) {
    const votes = await voteCounts(client, Array.from(predToCard.keys()));
    votes.forEach((c, predId) => {
      const cardId = predToCard.get(predId);
      if (cardId) bump(cardId, c.a + c.b);
    });
  }

  const now = Date.now();
  return news
    .map((n) => {
      const hours = (now - new Date(n.published_at).getTime()) / 3600e3;
      return { n, rank: (score.get(n.id) ?? 0) / Math.pow(hours + 2, 1.5), hours };
    })
    .sort((a, b) => b.rank - a.rank || a.hours - b.hours)
    .slice(0, limit)
    .map((x) => x.n);
}

export async function getTrendingCards(
  token: string | null,
  seenIds: string[]
): Promise<NewsCard[]> {
  const seenSet = new Set(seenIds);
  return (await rankTrending(db(token), 30)).filter((n) => !seenSet.has(n.id)).slice(0, 6);
}

export async function getAllTrendingCards(
  token: string | null,
  seenIds: string[] = []
): Promise<NewsCard[]> {
  const seenSet = new Set(seenIds);
  return (await rankTrending(db(token), 100)).filter((n) => !seenSet.has(n.id));
}

export async function getCategoryFeed(
  token: string | null,
  category: Category,
  seenIds: string[],
  includeSponsored = false
): Promise<FeedCard[]> {
  const client = db(token);
  const { data } = await client
    .from('news_cards')
    .select('*')
    .eq('category', category)
    .order('published_at', { ascending: false })
    .limit(50);
  const seenSet = new Set(seenIds);
  const news: NewsCard[] = ((data ?? []) as NewsCard[]).filter((n) => !seenSet.has(n.id));
  return withPredictions(client, news, includeSponsored);
}

/**
 * Daily briefing: the top stories of the last ~day in the user's topics, ranked like
 * Trending, at most 2 per topic so one topic can't fill the whole briefing.
 */
export async function getBriefing(
  token: string | null,
  categories: Category[],
  count = 5
): Promise<NewsCard[]> {
  const ranked = await rankTrending(db(token), 200);
  const dayAgo = Date.now() - 30 * 3600e3;
  const want = new Set(categories);
  const picked: NewsCard[] = [];
  const perCat = new Map<string, number>();
  const seenHeadlines = new Set<string>();
  for (const pass of [true, false]) {
    for (const n of ranked) {
      if (picked.length >= count) break;
      if (picked.includes(n) || seenHeadlines.has(n.headline)) continue;
      if (want.size && !want.has(n.category)) continue;
      if (pass && new Date(n.published_at).getTime() < dayAgo) continue; // fresh first, then fill
      if ((perCat.get(n.category) ?? 0) >= 2) continue;
      picked.push(n);
      seenHeadlines.add(n.headline);
      perCat.set(n.category, (perCat.get(n.category) ?? 0) + 1);
    }
  }
  return picked;
}
