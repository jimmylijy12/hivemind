import { db } from './supabase';

export async function getLikeCount(newsCardId: string): Promise<number> {
  const { count } = await db(null)
    .from('likes')
    .select('*', { count: 'exact', head: true })
    .eq('news_card_id', newsCardId);
  return count ?? 0;
}

export async function checkLike(
  token: string | null,
  userId: string,
  newsCardId: string
): Promise<boolean> {
  if (!userId) return false;
  const { data } = await db(token)
    .from('likes')
    .select('news_card_id')
    .eq('user_id', userId)
    .eq('news_card_id', newsCardId)
    .maybeSingle();
  return !!data;
}

export async function addLike(
  token: string | null,
  userId: string,
  newsCardId: string
): Promise<void> {
  if (!userId) return;
  await db(token)
    .from('likes')
    .upsert(
      { user_id: userId, news_card_id: newsCardId },
      { onConflict: 'user_id,news_card_id' }
    );
}

export async function removeLike(
  token: string | null,
  userId: string,
  newsCardId: string
): Promise<void> {
  if (!userId) return;
  await db(token)
    .from('likes')
    .delete()
    .eq('user_id', userId)
    .eq('news_card_id', newsCardId);
}
