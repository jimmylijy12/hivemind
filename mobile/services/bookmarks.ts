import { db } from './supabase';
import { NewsCard } from '../types';

export interface BookmarkItem {
  news_card_id: string;
  saved_at: string;
  news_cards: {
    headline: string;
    category: string;
    source_name: string;
    source_url: string;
    image_url: string | null;
  } | null;
}

export async function getBookmarks(
  token: string | null,
  userId: string
): Promise<BookmarkItem[]> {
  if (!userId) return [];
  const client = db(token);
  const { data } = await client
    .from('bookmarks')
    .select('news_card_id, saved_at, news_cards(headline, category, source_name, source_url, image_url)')
    .eq('user_id', userId)
    .order('saved_at', { ascending: false });
  return ((data ?? []) as unknown) as BookmarkItem[];
}

export async function addBookmark(
  token: string | null,
  userId: string,
  newsCardId: string
): Promise<void> {
  if (!userId) return;
  const { error } = await db(token)
    .from('bookmarks')
    .upsert(
      { user_id: userId, news_card_id: newsCardId, saved_at: new Date().toISOString() },
      { onConflict: 'user_id,news_card_id' }
    );
  if (error) throw new Error(error.message);
}

export async function removeBookmark(
  token: string | null,
  userId: string,
  newsCardId: string
): Promise<void> {
  if (!userId) return;
  const { error } = await db(token)
    .from('bookmarks')
    .delete()
    .eq('user_id', userId)
    .eq('news_card_id', newsCardId);
  // Throw so the optimistic UI can roll back (errors used to be silently ignored).
  if (error) throw new Error(error.message);
}

export async function getBookmarkedCards(
  token: string | null,
  userId: string
): Promise<NewsCard[]> {
  if (!userId) return [];
  const client = db(token);
  const { data: bm } = await client
    .from('bookmarks')
    .select('news_card_id')
    .eq('user_id', userId)
    .order('saved_at', { ascending: false });
  if (!bm || bm.length === 0) return [];
  const ids: string[] = (bm as any[]).map((b) => b.news_card_id);
  const { data: cards } = await client.from('news_cards').select('*').in('id', ids);
  const order = new Map(ids.map((id, i) => [id, i]));
  return ((cards ?? []) as NewsCard[]).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

export async function checkBookmark(
  token: string | null,
  userId: string,
  newsCardId: string
): Promise<boolean> {
  if (!userId) return false;
  const { data } = await db(token)
    .from('bookmarks')
    .select('news_card_id')
    .eq('user_id', userId)
    .eq('news_card_id', newsCardId)
    .maybeSingle();
  return !!data;
}
