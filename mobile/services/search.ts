import { db } from './supabase';
import { assembleFeed } from '../lib/feed';
import { Category, FeedCard, NewsCard, Prediction } from '../types';

const TRENDING_DOMAINS = [
  'bbc', 'cnn', 'reuters', 'nytimes', 'theguardian',
];

async function withPredictions(
  client: ReturnType<typeof db>,
  news: NewsCard[]
): Promise<FeedCard[]> {
  if (news.length === 0) return [];
  const newsIds = news.map((n) => n.id);
  const { data: predData } = await client
    .from('predictions')
    .select('*')
    .in('news_card_id', newsIds)
    .eq('status', 'live');
  const predictions: Prediction[] = predData ?? [];
  const newsMap = new Map(news.map((n) => [n.id, n]));
  const predsWithNews = predictions
    .map((p: any) => ({ ...p, news_card: newsMap.get(p.news_card_id)! }))
    .filter((p) => p.news_card != null);
  return assembleFeed(news, predsWithNews, Date.now());
}

export async function searchNewsCards(
  token: string | null,
  query: string
): Promise<FeedCard[]> {
  if (!query.trim()) return [];
  const client = db(token);
  const q = query.trim().replace(/'/g, "''");
  const { data } = await client
    .from('news_cards')
    .select('*')
    .or(`headline.ilike.%${q}%,body.ilike.%${q}%`)
    .order('published_at', { ascending: false })
    .limit(50);
  const news: NewsCard[] = (data ?? []) as NewsCard[];
  return withPredictions(client, news);
}

export async function getTrendingCards(
  token: string | null,
  seenIds: string[]
): Promise<NewsCard[]> {
  const client = db(token);
  const orFilter = TRENDING_DOMAINS
    .flatMap((s) => [`source_name.ilike.%${s}%`, `source_url.ilike.%${s}%`])
    .join(',');
  const { data } = await client
    .from('news_cards')
    .select('*')
    .or(orFilter)
    .order('published_at', { ascending: false })
    .limit(30);
  const seenSet = new Set(seenIds);
  return ((data ?? []) as NewsCard[]).filter((n) => !seenSet.has(n.id)).slice(0, 6);
}

export async function getAllTrendingCards(
  token: string | null,
  seenIds: string[] = []
): Promise<NewsCard[]> {
  const client = db(token);
  const orFilter = TRENDING_DOMAINS
    .flatMap((s) => [`source_name.ilike.%${s}%`, `source_url.ilike.%${s}%`])
    .join(',');
  const { data } = await client
    .from('news_cards')
    .select('*')
    .or(orFilter)
    .order('published_at', { ascending: false })
    .limit(200);
  const seenSet = new Set(seenIds);
  return ((data ?? []) as NewsCard[]).filter((n) => !seenSet.has(n.id));
}

export async function getCategoryFeed(
  token: string | null,
  category: Category,
  seenIds: string[]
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
  return withPredictions(client, news);
}
