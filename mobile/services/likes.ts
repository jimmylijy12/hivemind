import { db } from './supabase';
import { likeCounts } from './counts';

export async function getLikeCount(newsCardId: string): Promise<number> {
  return (await likeCounts(db(null), [newsCardId])).get(newsCardId) ?? 0;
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
  const { error } = await db(token)
    .from('likes')
    .upsert(
      { user_id: userId, news_card_id: newsCardId },
      { onConflict: 'user_id,news_card_id' }
    );
  if (error) throw new Error(error.message);
}

export async function removeLike(
  token: string | null,
  userId: string,
  newsCardId: string
): Promise<void> {
  if (!userId) return;
  const { error } = await db(token)
    .from('likes')
    .delete()
    .eq('user_id', userId)
    .eq('news_card_id', newsCardId);
  // Throw so the optimistic UI can roll back (errors used to be silently ignored).
  if (error) throw new Error(error.message);
}
